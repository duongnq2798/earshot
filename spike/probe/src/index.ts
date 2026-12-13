import api, { route } from '@forge/api';

interface CommentEvent {
  issue?: { id?: string; key?: string };
  comment?: Record<string, unknown>;
}

/** Logs the shape of a comment event, the trigger delay, and the comment's visibility over REST. */
export async function onCommented(event: CommentEvent): Promise<void> {
  const comment = event.comment ?? {};
  const created = typeof comment.created === 'string' ? Date.parse(comment.created) : Number.NaN;
  console.log(
    'probe:event',
    JSON.stringify({
      eventKeys: Object.keys(event),
      commentKeys: Object.keys(comment),
      jsdPublic: comment.jsdPublic ?? 'absent',
      hasProperties: 'properties' in comment,
      latencyMs: Number.isNaN(created) ? null : Date.now() - created,
    }),
  );
  const issueId = event.issue?.id;
  const commentId = comment.id;
  if (!issueId || typeof commentId !== 'string') return;
  const reply = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueId}/comment/${commentId}?expand=properties`);
  const body = (await reply.json()) as Record<string, unknown>;
  const properties = Array.isArray(body.properties) ? body.properties : [];
  console.log(
    'probe:rest',
    JSON.stringify({
      status: reply.status,
      jsdPublic: body.jsdPublic ?? 'absent',
      propertyKeys: properties.map((p: { key?: unknown }) => p.key),
    }),
  );
}
