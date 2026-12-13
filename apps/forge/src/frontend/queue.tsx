import { invoke, router } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  DynamicTable,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';
import type { BlindSpotRow, BlindSpots } from '../services/blindspots';
import { ageText, authorLabel, DEMO_NOTE, rowsKey, unwrap, WINDOW_OPTIONS } from './view';

function Rows(props: { rows: BlindSpotRow[]; silent: boolean }) {
  const rows = props.rows.map((row) => {
    const author = authorLabel(row.authorKind);
    return {
      key: row.id,
      cells: [
        {
          key: 'request',
          content: (
            <Stack space="space.050">
              <Button
                appearance="subtle"
                onClick={() => void router.open(`/browse/${row.issueKey}`)}
              >
                {row.issueKey}
              </Button>
              <Text>{row.summary}</Text>
            </Stack>
          ),
        },
        {
          key: 'why',
          content: (
            <Stack space="space.050">
              <Text>{props.silent ? row.evidence : `“${row.evidence}”`}</Text>
              <Inline space="space.100">
                {row.done ? <Lozenge appearance="removed">Resolved</Lozenge> : null}
                {author ? <Lozenge appearance="new">{author}</Lozenge> : null}
              </Inline>
            </Stack>
          ),
        },
        { key: 'age', content: ageText(row.ageDays) },
      ],
    };
  });
  return (
    <DynamicTable
      key={rowsKey(rows)}
      head={{
        cells: [
          { key: 'request', content: 'Request' },
          { key: 'why', content: props.silent ? 'What the customer is missing' : 'The note' },
          { key: 'age', content: props.silent ? 'Waiting' : 'Age' },
        ],
      }}
      rows={rows}
      emptyView={<Text>Nothing here. Customers can see every reply.</Text>}
    />
  );
}

function App() {
  const [days, setDays] = useState('30');
  const [data, setData] = useState<BlindSpots | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (window: string) => {
    try {
      setData(unwrap<BlindSpots>(await invoke('list', { days: Number(window) })));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load(days);
  }, [load, days]);

  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="center">
        <Heading size="medium">Customer blind spots</Heading>
        <Select
          inputId="earshot-window"
          options={WINDOW_OPTIONS.map((o) => ({ ...o }))}
          defaultValue={WINDOW_OPTIONS[1]}
          onChange={(option: { value: string } | null) => setDays(option?.value ?? '30')}
        />
      </Inline>
      {error ? <SectionMessage appearance="error">{error}</SectionMessage> : null}
      {!data && !error ? <Spinner label="Loading blind spots" /> : null}
      {data?.demo ? <Text>{DEMO_NOTE}</Text> : null}
      {data ? (
        <Stack space="space.300">
          <Stack space="space.100">
            <Heading size="small">Replies the customer never saw ({data.unseen.length})</Heading>
            <Rows rows={data.unseen} silent={false} />
          </Stack>
          <Stack space="space.100">
            <Heading size="small">Busy inside, silent outside ({data.silent.length})</Heading>
            <Rows rows={data.silent} silent />
          </Stack>
        </Stack>
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
