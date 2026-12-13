import { invoke } from '@forge/bridge';
import { Button, ButtonGroup, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';
import type { DemoStatus } from '../services/demo';
import { demoProgressText, unwrap } from './view';

/** Set up the demo and Remove demo data (spec §6.5, §13). */
export function DemoTab(props: { onMessage: (ok: boolean, text: string) => void }) {
  const { onMessage } = props;
  const [status, setStatus] = useState<DemoStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setStatus(unwrap<DemoStatus>(await invoke('demoStatus')));
    } catch (e) {
      onMessage(false, (e as Error).message);
    }
  }, [onMessage]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** One step per call until the demo is ready; pressing again resumes where it stopped. */
  const setUp = async () => {
    setBusy(true);
    try {
      let next: DemoStatus;
      do {
        next = unwrap<DemoStatus>(await invoke('demoStep'));
        setStatus(next);
      } while (next.phase !== 'ready');
      onMessage(true, 'The demo is ready.');
    } catch (e) {
      onMessage(false, `${(e as Error).message} Press the button again to continue.`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!status) return;
    setBusy(true);
    try {
      const next = unwrap<DemoStatus>(await invoke('removeDemo', { confirm: status.projectKey }));
      setStatus(next);
      setConfirming(false);
      onMessage(true, 'The demo data is removed.');
    } catch (e) {
      onMessage(false, (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!status) return <Spinner label="Loading the demo status" />;
  const progress = demoProgressText(status);
  return (
    <Stack space="space.200">
      <Text>
        Set up the demo creates the service project {status.projectName} ({status.projectKey}) with
        three fictional customer organizations, 8 customers at example.com and {status.total}{' '}
        requests: 5 replies the customer never saw, 3 requests that went silent and 10 notes written
        to colleagues. It takes about two minutes. Comments cannot be backdated, so demo requests
        show simulated ages.
      </Text>
      {progress ? <Text>{progress}</Text> : null}
      {busy ? <Spinner label="Working on the demo" /> : null}
      {status.phase !== 'ready' ? (
        <Button appearance="primary" isDisabled={busy} onClick={() => void setUp()}>
          {status.phase === 'none' ? 'Set up the demo' : 'Continue setting up the demo'}
        </Button>
      ) : null}
      {status.phase !== 'none' && !confirming ? (
        <Button appearance="subtle" isDisabled={busy} onClick={() => setConfirming(true)}>
          Remove demo data
        </Button>
      ) : null}
      {confirming ? (
        <SectionMessage appearance="warning" title={`Remove ${status.projectKey}?`}>
          <Stack space="space.100">
            <Text>
              This moves the {status.projectKey} project to the trash, where a Jira admin can
              restore it for 60 days, deletes the three demo organizations and deletes Earshot's
              findings for {status.projectKey}. The {status.customersKept} demo customer accounts
              stay: Jira has no way for an app to delete them.
            </Text>
            <ButtonGroup>
              <Button appearance="danger" isDisabled={busy} onClick={() => void remove()}>
                {`Yes, remove ${status.projectKey}`}
              </Button>
              <Button appearance="subtle" isDisabled={busy} onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </ButtonGroup>
          </Stack>
        </SectionMessage>
      ) : null}
    </Stack>
  );
}
