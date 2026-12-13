import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  Form,
  Heading,
  Label,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  Toggle,
  useForm,
} from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';
import type { GlobalSettings, ProjectSettings } from '../domain/settings';
import type { AdminState } from '../services/admin';
import { DemoTab } from './demo-tab';
import { unwrap } from './view';

type NotificationKey = keyof ProjectSettings['notifications'];

/** Mirrors Project settings > Customer notifications, in the same order. */
const NOTIFICATION_ROWS: { key: NotificationKey; label: string }[] = [
  { key: 'requestCreated', label: 'Request created' },
  { key: 'publicCommentAdded', label: 'Public comment added' },
  { key: 'customerVisibleStatusChanged', label: 'Customer-visible status changed' },
  { key: 'requestResolved', label: 'Request resolved' },
  { key: 'requestReopened', label: 'Request reopened' },
  { key: 'participantAdded', label: 'Participant added' },
  { key: 'organizationAdded', label: 'Organization added' },
];

function ProjectForm(props: {
  projectKey: string;
  settings: ProjectSettings;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [notifications, setNotifications] = useState(props.settings.notifications);
  const { handleSubmit, register, getFieldId } = useForm({
    defaultValues: {
      minWorkingDays: String(props.settings.silent.minWorkingDays),
      minInternalEvents: String(props.settings.silent.minInternalEvents),
    },
  });
  const save = async (values: { minWorkingDays: string; minInternalEvents: string }) => {
    try {
      unwrap(
        await invoke('saveProjectSettings', {
          projectKey: props.projectKey,
          settings: {
            notifications,
            silent: {
              minWorkingDays: Number(values.minWorkingDays),
              minInternalEvents: Number(values.minInternalEvents),
            },
          },
        }),
      );
      props.onSaved(`Saved the settings for ${props.projectKey}.`);
    } catch (e) {
      props.onError((e as Error).message);
    }
  };
  return (
    <Form onSubmit={handleSubmit(save)}>
      <Stack space="space.150">
        <Text>
          Copy what is switched on in this project's Customer notifications settings. Earshot cannot
          read them, so the customer's view uses these.
        </Text>
        {NOTIFICATION_ROWS.map((row) => (
          <Stack key={row.key} space="space.050">
            <Label labelFor={`n-${row.key}`}>{row.label}</Label>
            <Toggle
              id={`n-${row.key}`}
              isChecked={notifications[row.key] === true}
              onChange={() =>
                setNotifications({ ...notifications, [row.key]: notifications[row.key] !== true })
              }
            />
          </Stack>
        ))}
        <Label labelFor={getFieldId('minWorkingDays')}>
          Silent outside after this many working days (1 to 30)
        </Label>
        <Textfield type="number" {...register('minWorkingDays')} />
        <Label labelFor={getFieldId('minInternalEvents')}>
          ...and at least this many internal notes or status changes (1 to 50)
        </Label>
        <Textfield type="number" {...register('minInternalEvents')} />
        <Button appearance="primary" type="submit">
          Save project settings
        </Button>
      </Stack>
    </Form>
  );
}

function GlobalForm(props: {
  global: GlobalSettings;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [llmEnabled, setLlmEnabled] = useState(props.global.llmEnabled);
  const { handleSubmit, register, getFieldId } = useForm({
    defaultValues: { dailyCap: String(props.global.dailyCap) },
  });
  const save = async (values: { dailyCap: string }) => {
    try {
      unwrap(
        await invoke('saveGlobalSettings', {
          settings: { llmEnabled, dailyCap: Number(values.dailyCap) },
        }),
      );
      props.onSaved('Saved the language model settings.');
    } catch (e) {
      props.onError((e as Error).message);
    }
  };
  return (
    <Form onSubmit={handleSubmit(save)}>
      <Stack space="space.150">
        <Label labelFor="llmEnabled">Ask Claude about notes the rules are unsure of</Label>
        <Toggle
          id="llmEnabled"
          isChecked={llmEnabled}
          onChange={() => setLlmEnabled(!llmEnabled)}
        />
        <Label labelFor={getFieldId('dailyCap')}>
          Most language model calls per day (0 to 5000)
        </Label>
        <Textfield type="number" {...register('dailyCap')} />
        <Button appearance="primary" type="submit">
          Save
        </Button>
      </Stack>
    </Form>
  );
}

const WHY_TEXT = {
  off: 'the language model is switched off',
  cap: 'the daily cap was reached',
  error: 'the language model did not answer',
  invalid: 'the language model gave an unusable answer',
} as const;

function App() {
  const [state, setState] = useState<AdminState | null>(null);
  const [projectKey, setProjectKey] = useState<string | null>(null);
  const [project, setProject] = useState<ProjectSettings | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setState(unwrap<AdminState>(await invoke('getAdmin')));
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!projectKey) return;
    setProject(null);
    void invoke('getProjectSettings', { projectKey })
      .then((reply) => setProject(unwrap<ProjectSettings>(reply)))
      .catch((e: Error) => setMessage({ ok: false, text: e.message }));
  }, [projectKey]);

  const saved = (text: string) => {
    setMessage({ ok: true, text });
    void load();
  };
  const failed = (text: string) => setMessage({ ok: false, text });
  const showMessage = useCallback((ok: boolean, text: string) => setMessage({ ok, text }), []);

  if (!state) return <Spinner label="Loading Earshot settings" />;
  const last = state.health.lastRulesOnly;
  return (
    <Stack space="space.200">
      <Heading size="medium">Earshot</Heading>
      {message ? (
        <SectionMessage appearance={message.ok ? 'success' : 'error'}>
          {message.text}
        </SectionMessage>
      ) : null}
      <Tabs id="earshot-admin-tabs">
        <TabList>
          <Tab>Projects</Tab>
          <Tab>Language model</Tab>
          <Tab>Health</Tab>
          <Tab>Demo</Tab>
        </TabList>
        <TabPanel>
          <Stack space="space.200">
            <Select
              inputId="earshot-project"
              placeholder="Choose a service project"
              options={state.projects.map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }))}
              onChange={(option: { value: string } | null) => setProjectKey(option?.value ?? null)}
            />
            {projectKey && !project ? <Spinner label="Loading project settings" /> : null}
            {projectKey && project ? (
              <ProjectForm
                key={projectKey}
                projectKey={projectKey}
                settings={project}
                onSaved={saved}
                onError={failed}
              />
            ) : null}
          </Stack>
        </TabPanel>
        <TabPanel>
          <GlobalForm global={state.global} onSaved={saved} onError={failed} />
        </TabPanel>
        <TabPanel>
          <Stack space="space.100">
            <Text>
              Language model calls today ({state.health.day}): {state.health.llmCalls} of{' '}
              {state.global.dailyCap}
            </Text>
            <Text>
              {last
                ? `Last time Earshot worked on rules alone: ${last.at.slice(0, 16).replace('T', ' ')} UTC, because ${WHY_TEXT[last.why]}.`
                : 'Earshot has not had to work on rules alone.'}
            </Text>
          </Stack>
        </TabPanel>
        <TabPanel>
          <DemoTab onMessage={showMessage} />
        </TabPanel>
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
