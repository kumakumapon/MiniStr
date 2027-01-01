import { validOrderEffects } from '../game/battlefieldActivity';
import {
  isFourArmySpectatorEnvelope,
  encodeFourArmySpectatorSave,
  type FourArmySpectatorSave,
  FOUR_ARMY_FILE_BYTES,
  FOUR_ARMY_COMMAND_LIMIT,
  FOUR_ARMY_CHECKPOINT_INTERVAL,
} from '../game/fourArmySpectatorSave';
import { isFourArmyState } from '../game/fourArmyEngine';
import { handleFourArmyFileRequestAsync, type FourArmyFileRequest, type FourArmyFileResult } from '../game/fourArmySpectatorProtocol';
import type { GameResult } from '../game/types';
import { isFourArmyExperience, fourArmyExperienceManifest } from '../game/fourArmyExperience';

/** Owns the trusted verifier Worker. Cancellation settles callers and terminates replay validation. */
export class FourArmyFileCodec {
  private generation = 0;
  // One isolated record, owned by this verifier. Never trust file-supplied checkpoints.
  private last?: FourArmyFileResult;
  private reuse(value: string | FourArmySpectatorSave): FourArmyFileResult | undefined {
    const last = this.last;
    if (!last) return;
    if (typeof value === 'string') return last.text === value ? last : undefined;
    // Revalidate the envelope and size. Only presentation metadata may differ.
    if (!value?.archive?.payload?.commands || value.archive.payload.commands.length !== last.save.archive.payload.commands.length) return;
    const encoded = encodeFourArmySpectatorSave(value);
    if (!encoded.ok) return;
    const { name, savedAt, speed } = value;
    const updated = { ...last.save, name, savedAt, speed };
    if (encoded.value === last.text) return last;
    const expected = encodeFourArmySpectatorSave(updated);
    if (!expected.ok || expected.value !== encoded.value) return;
    return { ...last, text: encoded.value, save: updated };
  }
  private worker?: Worker;
  private settle?: (v: GameResult<FourArmyFileResult> | undefined) => void;
  constructor(private createWorker: () => Worker = () => new Worker(new URL('./fourArmyFileWorker.ts', import.meta.url), { type: 'module' })) {}
  cancel(): void {
    this.generation++;
    const w = this.worker;
    this.worker = undefined;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      w.terminate();
    }
    const done = this.settle;
    this.settle = undefined;
    done?.(undefined);
  }
  run(value: string | FourArmySpectatorSave, progress?: (done: number, total: number) => void): Promise<GameResult<FourArmyFileResult> | undefined> {
    this.cancel();
    const generation = this.generation;
    const reused = this.reuse(value);
    if (reused) {
      return Promise.resolve().then(() => {
        if (generation !== this.generation) return;
        // reuse returns only private data, including validated scalar metadata.
        // Copy once at the public boundary, after the cancellation check.
        this.last = reused;
        return { ok: true as const, value: structuredClone(reused) };
      });
    }
    const id = this.generation,
      request: FourArmyFileRequest = typeof value === 'string' ? { id, action: 'decode', text: value } : { id, action: 'encode', value: structuredClone(value) };
    return new Promise((resolve) => {
      this.settle = resolve;
      const finish = (result: GameResult<FourArmyFileResult>) => {
        if (id !== this.generation) return;
        this.settle = undefined;
        const w = this.worker;
        this.worker = undefined;
        if (w) {
          w.onmessage = null;
          w.onerror = null;
          w.terminate();
        }
        if (result.ok && result.value.save.archive.payload.commands.length >= 64) this.last = structuredClone(result.value);
        resolve(result);
      };
      let lastProgress = -1;
      const accept = (reply: unknown) => {
        if (id !== this.generation) return;
        if (reply && typeof reply === 'object' && 'id' in reply && reply.id === id && 'kind' in reply && reply.kind === 'progress') {
          if (
            !('done' in reply) ||
            !('total' in reply) ||
            !Number.isInteger(reply.done) ||
            !Number.isInteger(reply.total) ||
            (reply.done as number) < lastProgress ||
            (reply.done as number) < 0 ||
            (reply.total as number) > FOUR_ARMY_COMMAND_LIMIT ||
            (reply.done as number) > (reply.total as number)
          )
            return finish({ ok: false, error: '4軍ファイルの進行状況が不正です。' });
          lastProgress = reply.done as number;
          progress?.(reply.done as number, reply.total as number);
          return;
        }
        if (
          !reply ||
          typeof reply !== 'object' ||
          !('id' in reply) ||
          reply.id !== id ||
          !('result' in reply) ||
          !reply.result ||
          typeof reply.result !== 'object' ||
          !('ok' in reply.result)
        )
          return finish({ ok: false, error: '4軍ファイルの応答が不正です。' });
        const r = reply.result;
        if (r.ok === false) return finish({ ok: false, error: 'error' in r && typeof r.error === 'string' ? r.error.slice(0, 300) : '4軍ファイルを確認できません。' });
        if (r.ok !== true || !('value' in r) || !r.value || typeof r.value !== 'object') return finish({ ok: false, error: '4軍ファイルの応答が不正です。' });
        const v = r.value as Record<string, unknown>;
        if (
          typeof v.text !== 'string' ||
          v.text.length > FOUR_ARMY_FILE_BYTES ||
          (request.action === 'decode' && v.text !== request.text) ||
          !isFourArmySpectatorEnvelope(v.save) ||
          !Array.isArray(v.checkpoints) ||
          v.checkpoints.length > 33
        )
          return finish({ ok: false, error: '4軍ファイルの応答が不正です。' });
        const checkpoints = v.checkpoints;
        if (
          (v.save.schemaVersion === 4 || v.save.schemaVersion === 5 || v.save.schemaVersion === 6 || v.save.schemaVersion === 7 || v.save.schemaVersion === 8) &&
          (!isFourArmyExperience(v.experience, v.save.archive.payload.commands.length) ||
            JSON.stringify(fourArmyExperienceManifest(v.experience)) !== JSON.stringify(v.save.format === 'ministr-four-army-configurable' ? v.save.experience : undefined))
        )
          return finish({ ok: false, error: '4軍ファイルの目撃・行動履歴が不正です。' });
        if (
          checkpoints.length !== Math.floor(v.save.archive.payload.commands.length / FOUR_ARMY_CHECKPOINT_INTERVAL) + 1 ||
          !checkpoints.every((p, i) => p && typeof p === 'object' && p.position === i * FOUR_ARMY_CHECKPOINT_INTERVAL && isFourArmyState(p.state))
        )
          return finish({ ok: false, error: '4軍ファイルのチェックポイントが不正です。' });
        // Only this owned verifier Worker derives checkpoints; files cannot provide them.
        finish({
          ok: true,
          value: {
            text: v.text,
            save: v.save,
            checkpoints,
            ...(validOrderEffects(v.effects, v.save.archive.payload.commands) ? { effects: v.effects } : {}),
            ...(v.save.schemaVersion === 4 || v.save.schemaVersion === 5 || v.save.schemaVersion === 6 || v.save.schemaVersion === 7 || v.save.schemaVersion === 8
              ? { experience: v.experience as import('../game/fourArmyExperience').FourArmyExperience }
              : {}),
          },
        });
      };
      try {
        this.worker = this.createWorker();
        this.worker.onmessage = (e) => accept(e.data);
        this.worker.onerror = () => finish({ ok: false, error: '4軍ファイルの検証に失敗しました。' });
        this.worker.postMessage(request);
      } catch {
        if (this.worker) return finish({ ok: false, error: '4軍ファイルを送信できません。' });
        void handleFourArmyFileRequestAsync(
          request,
          () => id === this.generation,
          (id, done, total) => accept({ id, kind: 'progress', done, total }),
        )
          .then((reply) => {
            if (reply) accept(reply);
          })
          .catch(() => finish({ ok: false, error: '4軍ファイルを確認できません。' }));
      }
    });
  }
}
