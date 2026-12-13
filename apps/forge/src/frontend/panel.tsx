import { invoke, realtime } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  ButtonGroup,
  DynamicTable,
  EmptyState,
  Form,
  Heading,
  Inline,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  RadioGroup,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  useForm,
  useProductContext,
} from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';
import { REALTIME_CHANNEL } from '../keys';
import type { FindingView, PanelState } from '../services/panel';
import {
  authorLabel,
  DEMO_NOTE,
  DISMISS_OPTIONS,
  EXPECTATION_LOZENGE,
  type LiveStatus,
  liveEventOf,
  liveStatusText,
  rowsKey,
  sameIssue,
  unwrap,
  warningTitle,
} from './view';

const POLL_MS = 30_000;

type Ready = Extract<PanelState, { kind: 'ready' }>;

function ReplyForm(props: {
  draft: string;
  removed: { kind: string; text: string }[];
  busy: boolean;
  onPost: (text: string) => void;
  onCancel: () => void;
}) {
  // Uncontrolled: a controlled UI Kit field loses keystrokes through the bridge.
  const { handleSubmit, register } = useForm({ defaultValues: { reply: props.draft } });
  return (
    <Form onSubmit={handleSubmit((values: { reply: string }) => props.onPost(values.reply))}>
      <ModalBody>
        <Stack space="space.150">
          <Text>Edit the reply, then post it. The internal note stays as it is.</Text>
          <TextArea {...register('reply')} resize="vertical" minimumRows={8} />
          {props.removed.length > 0 ? (
            <Text>Left out for the customer: {props.removed.map((r) => r.text).join(' · ')}</Text>
          ) : null}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <ButtonGroup>
          <Button appearance="subtle" onClick={props.onCancel}>
            Cancel
          </Button>
          <Button appearance="primary" type="submit" isDisabled={props.busy}>
            Post as reply to customer
          </Button>
        </ButtonGroup>
      </ModalFooter>
    </Form>
  );
}

function Warning(props: {
  finding: FindingView;
  firstName: string;
  onReply: () => void;
  onDismiss: () => void;
}) {
  const { finding } = props;
  const author = authorLabel(finding.authorKind);
  return (
    <SectionMessage appearance="warning" title={warningTitle(props.firstName)}>
      <Stack space="space.100">
        <Text>“{finding.evidence}”</Text>
        {finding.reasons.map((r) => (
          <Text key={r.code}>· {r.text}</Text>
        ))}
        <Inline space="space.100">
          {author ? <Lozenge appearance="new">{author}</Lozenge> : null}
          {finding.mode === 'rules-only' ? (
            <Lozenge appearance="moved">Checked by rules only</Lozenge>
          ) : null}
        </Inline>
        <ButtonGroup>
          <Button appearance="primary" onClick={props.onReply}>
            Post as reply to customer
          </Button>
          <Button appearance="subtle" onClick={props.onDismiss}>
            Not for the customer
          </Button>
        </ButtonGroup>
      </Stack>
    </SectionMessage>
  );
}

function Timeline({ state }: { state: Ready }) {
  const rows = [...state.timeline.entries].reverse().map((entry) => {
    const lozenge = EXPECTATION_LOZENGE[entry.expectation.label];
    return {
      key: entry.id,
      cells: [
        { key: 'when', content: entry.at.slice(0, 16).replace('T', ' ') },
        {
          key: 'what',
          content: (
            <Stack space="space.050">
              <Text>{entry.title}</Text>
              {entry.quote ? <Text>“{entry.quote}”</Text> : null}
            </Stack>
          ),
        },
        {
          key: 'email',
          content: (
            <Stack space="space.050">
              <Lozenge appearance={lozenge.tone}>{lozenge.text}</Lozenge>
              <Text>{entry.expectation.text}</Text>
            </Stack>
          ),
        },
      ],
    };
  });
  return (
    <Stack space="space.100">
      <DynamicTable
        key={rowsKey(rows)}
        head={{
          cells: [
            { key: 'when', content: 'When (UTC)' },
            { key: 'what', content: 'What happened' },
            { key: 'email', content: 'Email to the customer' },
          ],
        }}
        rows={rows}
        emptyView={<Text>Nothing has happened on this request yet.</Text>}
      />
      {state.timeline.omitted > 0 ? (
        <Text>{state.timeline.omitted} older events are not shown.</Text>
      ) : null}
      <Text>{state.timeline.footer}</Text>
    </Stack>
  );
}

function App() {
  const context = useProductContext();
  const issueId = (context?.extension as { issue?: { id?: unknown } } | undefined)?.issue?.id;
  const [state, setState] = useState<PanelState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replying, setReplying] = useState<{
    finding: FindingView;
    draft: string | null;
    removed: { kind: string; text: string }[];
  } | null>(null);
  const [dismissing, setDismissing] = useState<FindingView | null>(null);
  const [reason, setReason] = useState<string>('to_colleague');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<LiveStatus>('connecting');

  const load = useCallback(async () => {
    try {
      setState(unwrap<PanelState>(await invoke('getPanel')));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    let subscription: { unsubscribe: () => void } | null = null;
    void realtime
      .subscribeGlobal(REALTIME_CHANNEL, (payload: unknown, error?: Error) => {
        if (error) {
          setLive('off');
          return;
        }
        const event = liveEventOf(payload);
        if (event && sameIssue(issueId, event.issueId)) void load();
      })
      .then((s) => {
        subscription = s as { unsubscribe: () => void };
        setLive('on');
      })
      .catch(() => setLive('off'));
    return () => {
      clearInterval(timer);
      subscription?.unsubscribe();
    };
  }, [load, issueId]);

  const openReply = async (finding: FindingView) => {
    setReplying({ finding, draft: null, removed: [] });
    try {
      const preview = unwrap<{ text: string; removed: { kind: string; text: string }[] }>(
        await invoke('preview', { findingId: finding.id }),
      );
      setReplying({ finding, draft: preview.text, removed: preview.removed });
    } catch (e) {
      setReplying(null);
      setError((e as Error).message);
    }
  };

  const post = async (text: string) => {
    if (!replying) return;
    setBusy(true);
    try {
      const result = unwrap<{ already: boolean }>(
        await invoke('repost', { findingId: replying.finding.id, text }),
      );
      setNotice(
        result.already ? 'This reply was already posted.' : 'Reply posted to the customer.',
      );
      setReplying(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async (finding: FindingView, why: string) => {
    setBusy(true);
    try {
      unwrap(await invoke('dismiss', { findingId: finding.id, reason: why }));
      setDismissing(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!state && !error) return <Spinner label="Loading Earshot" />;
  if (state?.kind === 'not-a-request') {
    return (
      <EmptyState
        header="Not a service request"
        description="Earshot checks requests in Jira Service Management projects."
      />
    );
  }

  return (
    <Stack space="space.200">
      {error ? <SectionMessage appearance="error">{error}</SectionMessage> : null}
      {notice ? <SectionMessage appearance="success">{notice}</SectionMessage> : null}
      {state?.kind === 'ready' ? (
        <Tabs id="earshot-tabs">
          <TabList>
            <Tab>Warnings ({state.unseen.length + (state.silent ? 1 : 0)})</Tab>
            <Tab>Customer's view</Tab>
          </TabList>
          <TabPanel>
            <Stack space="space.200">
              {state.unseen.map((finding) => (
                <Warning
                  key={finding.id}
                  finding={finding}
                  firstName={state.reporterFirstName}
                  onReply={() => void openReply(finding)}
                  onDismiss={() => {
                    setReason('to_colleague');
                    setDismissing(finding);
                  }}
                />
              ))}
              {state.silent ? (
                <SectionMessage appearance="information" title="Busy inside, silent outside">
                  <Stack space="space.100">
                    <Text>{state.silent.evidence}</Text>
                    <Button
                      appearance="subtle"
                      isDisabled={busy}
                      onClick={() => state.silent && void dismiss(state.silent, 'other')}
                    >
                      Not silent
                    </Button>
                  </Stack>
                </SectionMessage>
              ) : null}
              {state.demo ? <Text>{DEMO_NOTE}</Text> : null}
              {state.unseen.length === 0 && !state.silent ? (
                <Text>No warnings. Every reply on this request reached the customer.</Text>
              ) : null}
              <Button appearance="subtle" onClick={() => void load()}>
                Refresh
              </Button>
              {liveStatusText(live) ? <Text>{liveStatusText(live)}</Text> : null}
            </Stack>
          </TabPanel>
          <TabPanel>
            <Stack space="space.100">
              <Heading size="small">What the customer saw and was told</Heading>
              <Timeline state={state} />
            </Stack>
          </TabPanel>
        </Tabs>
      ) : null}
      <ModalTransition>
        {replying ? (
          <Modal onClose={() => setReplying(null)}>
            <ModalHeader>
              <ModalTitle>Reply to the customer</ModalTitle>
            </ModalHeader>
            {replying.draft === null ? (
              <ModalBody>
                <Spinner label="Preparing the reply" />
              </ModalBody>
            ) : (
              <ReplyForm
                draft={replying.draft}
                removed={replying.removed}
                busy={busy}
                onPost={(text) => void post(text)}
                onCancel={() => setReplying(null)}
              />
            )}
          </Modal>
        ) : null}
        {dismissing ? (
          <Modal onClose={() => setDismissing(null)}>
            <ModalHeader>
              <ModalTitle>Why is this not for the customer?</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <RadioGroup
                name="reason"
                options={DISMISS_OPTIONS.map((o) => ({ ...o }))}
                value={reason}
                onChange={(e) => setReason(String(e.target.value ?? 'other'))}
              />
            </ModalBody>
            <ModalFooter>
              <ButtonGroup>
                <Button appearance="subtle" onClick={() => setDismissing(null)}>
                  Cancel
                </Button>
                <Button
                  appearance="primary"
                  isDisabled={busy}
                  onClick={() => void dismiss(dismissing, reason)}
                >
                  Not for the customer
                </Button>
              </ButtonGroup>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
