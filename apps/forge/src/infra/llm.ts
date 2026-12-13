import type { LlmRequest } from '@earshot/engine';
import { chat, list } from '@forge/llm';
import type { LlmPort } from '../ports';

/** Used only when list() offers no active Haiku. */
export const FALLBACK_MODEL = 'claude-sonnet-4-6';

type Version = [number, number, number];

/** [major, minor, date] from a name such as claude-haiku-5-5 or claude-haiku-4-5-20251001. */
export function haikuVersion(name: string): Version | null {
  const match = /^claude-haiku-(\d+)(?:-(\d{1,2}))?(?:-(\d{8}))?$/.exec(name);
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

const compare = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The newest active Haiku (spec §8.1: Claude Haiku via Forge LLM). */
export function chooseModel(models: { model: string; status: string }[]): string {
  let best: { name: string; version: Version } | null = null;
  for (const m of models) {
    if (m.status.toLowerCase() !== 'active') continue;
    const version = haikuVersion(m.model);
    if (version && (!best || compare(version, best.version) > 0)) {
      best = { name: m.model, version };
    }
  }
  return best?.name ?? FALLBACK_MODEL;
}

const MODEL_TTL_MS = 3_600_000;

export class ForgeLlm implements LlmPort {
  private model: { name: string; at: number } | null = null;

  private async pick(): Promise<string> {
    if (this.model && Date.now() - this.model.at < MODEL_TTL_MS) return this.model.name;
    const { models } = await list();
    const name = chooseModel(models.map((m) => ({ model: m.model, status: m.status })));
    this.model = { name, at: Date.now() };
    return name;
  }

  async complete(request: LlmRequest): Promise<string> {
    const response = await chat({
      model: await this.pick(),
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user },
      ],
      max_completion_tokens: request.maxOutputTokens,
    });
    const content = response.choices[0]?.message.content ?? '';
    return typeof content === 'string' ? content : content.map((part) => part.text).join('');
  }
}
