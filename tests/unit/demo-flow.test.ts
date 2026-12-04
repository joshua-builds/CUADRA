/**
 * The single-device demo, end to end, on the in-memory store: the seeded data, then a new
 * agreement from a draft through confirmation, link, the other person's tap, a finished
 * stage and its simulated payment.
 */
import { describe, expect, it } from 'vitest';
import * as demo from '@/features/demo';
import { resetStore } from '@/features/store/memory';
import type { Agreement } from '@/shared/types';

const list = (): Promise<readonly Agreement[]> =>
  new Promise((resolve) => {
    let off: (() => void) | null = null;
    off = demo.listMine((l) => {
      resolve(l);
      queueMicrotask(() => off?.());
    });
  });

describe('the demo', () => {
  it('seeds one advanced agreement and one waiting for the other person', async () => {
    resetStore();
    await demo.ensureDemo();
    const mine = await list();
    const statuses = mine.map((a) => a.status).sort();
    expect(statuses).toEqual(['active', 'invited']);
    const live = mine.find((a) => a.status === 'active') as Agreement;
    const stages = await demo.readStages(live.id);
    expect(stages.map((s) => s.status)).toEqual(['paid', 'delivered', 'pending']);
    expect(stages[0]?.simulatedPaymentRef).toMatch(/^SIM-/);
    expect(demo.agreementForToken('demo-fachada')).not.toBeNull();
  });

  it('runs a new agreement from the draft to a simulated payment', async () => {
    await demo.ensureDemo();
    const created = await demo.confirmDraft(
      {
        terms: {
          what: 'Pintar la sala y el comedor',
          amount: { minorUnits: 80_000, currency: 'PEN' },
          deadline: '2026-12-11',
          includes: ['pintura'],
          excludes: [],
          place: null,
        },
        tooLong: [],
        unverified: false,
      },
      'Sra. Mendoza',
    );
    expect(created.status).toBe('signed');
    expect(created.participants.provider.proofLevel).toBe('signed');

    const token = await demo.invite(created.id);
    const seen = await demo.openAsClient(token);
    expect(seen?.status).toBe('invited');
    expect(seen?.participantUids).toContain(demo.CLIENT.uid);

    await demo.confirmAs(created.id);
    const [stage] = await demo.readStages(created.id);
    expect(stage?.amount).toEqual({ minorUnits: 80_000, currency: 'PEN' });

    await demo.finishStage(stage!.id, 'pending');
    const ref = await demo.approveStage(stage!.id);
    expect(ref).toMatch(/^SIM-/);
    expect((await demo.readStages(created.id))[0]?.status).toBe('paid');
  });

  it('"No quiero confirmar" leaves the agreement declined', async () => {
    await demo.ensureDemo();
    const created = await demo.confirmDraft(
      {
        terms: { what: 'Cambiar la terma', amount: { minorUnits: 30_000, currency: 'PEN' }, deadline: '2026-12-20', includes: [], excludes: [], place: null },
        tooLong: [],
        unverified: false,
      },
      'Don Pepe',
    );
    const token = await demo.invite(created.id);
    await demo.openAsClient(token);
    await demo.declineAs(created.id);
    demo.actAs('worker');
    const mine = await list();
    expect(mine.find((a) => a.id === created.id)?.status).toBe('declined');
  });

  it('a QR is SVG and the seal is shown short', async () => {
    expect(await demo.qrSvg('http://localhost/c/x')).toContain('<svg');
    expect(demo.sealShort('abcdef0123456789')).toBe('ABCD EF01');
    expect(demo.moneyText({ minorUnits: 80_000, currency: 'PEN' }).words).toBe('ochocientos con 00/100 soles');
  });
});
