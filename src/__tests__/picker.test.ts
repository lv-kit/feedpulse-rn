const pick = jest.fn();
const cancel = jest.fn();
let os = 'ios';
jest.mock('react-native', () => ({
  get Platform() { return { OS: os }; },
  NativeModules: { FeedpulsePicker: { pickTarget: (...a: unknown[]) => pick(...a), cancelPick: () => cancel() } },
}));

import { pickTarget, cancelPickTarget, FeedpulsePickError } from '../picker';
import { sanitizeTarget } from '../target';

beforeEach(() => { pick.mockReset(); cancel.mockReset(); os = 'ios'; });

test('testID が target.id になり platform は react-native に上書き', async () => {
  pick.mockResolvedValue({ platform: 'ios', id: 'checkout-button', rect: { x: 1, y: 2, w: 3, h: 4 }, label: 'Buy' });
  const t = await pickTarget({ screen: 'Checkout' });
  expect(t).toEqual({ platform: 'react-native', id: 'checkout-button', rect: { x: 1, y: 2, w: 3, h: 4 }, label: 'Buy', screen: 'Checkout' });
});

test('キャンセルは null（reject しない）', async () => {
  pick.mockResolvedValue(null);
  await expect(pickTarget()).resolves.toBeNull();
});

test('不正な戻り値は invalid_target', async () => {
  pick.mockResolvedValue({ label: 'only label', rect: { x: 0, y: 0, w: 1, h: 1 } });
  await expect(pickTarget()).rejects.toMatchObject({ code: 'invalid_target' });
});

test('二重起動は already_picking、完了後は再実行できる', async () => {
  let resolve!: (v: unknown) => void;
  pick.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
  const first = pickTarget();
  await expect(pickTarget()).rejects.toMatchObject({ code: 'already_picking' });
  await expect(pickTarget()).rejects.toBeInstanceOf(FeedpulsePickError);
  resolve(null);
  await first;
  pick.mockResolvedValue(null);
  await expect(pickTarget()).resolves.toBeNull();
});

test('native エラーは native_error', async () => {
  pick.mockRejectedValue(new Error('boom'));
  await expect(pickTarget()).rejects.toMatchObject({ code: 'native_error', message: 'boom' });
});

test.each(['invalid_options', 'pick_failed'])('native の %s 拒否は native_error で伝わる', async (code) => {
  pick.mockRejectedValue(Object.assign(new Error('bad options'), { code }));
  await expect(pickTarget()).rejects.toMatchObject({ code: 'native_error', message: 'bad options' });
  pick.mockResolvedValue(null);
  await expect(pickTarget()).resolves.toBeNull();
});

test('web 等は unavailable', async () => {
  os = 'web';
  await expect(pickTarget()).rejects.toMatchObject({ code: 'unavailable' });
});

test('cancelPickTarget はネイティブへ委譲', () => {
  cancelPickTarget();
  expect(cancel).toHaveBeenCalled();
});

describe('sanitizeTarget (web の context.ts と同一規則)', () => {
  test('制御文字除去・label は 200 に切り詰め・NaN rect は捨てる', () => {
    const t = sanitizeTarget({ id: 'a\u0000b', label: 'x'.repeat(500), rect: { x: NaN, y: 0, w: 1, h: 1 } });
    expect(t?.id).toBe('ab');
    expect(t?.label?.length).toBe(200);
    expect(t?.rect).toBeUndefined();
  });
  test('rect: 負の w/h・絶対値超過は捨てる', () => {
    expect(sanitizeTarget({ id: 'a', rect: { x: 0, y: 0, w: -1, h: 1 } })?.rect).toBeUndefined();
    expect(sanitizeTarget({ id: 'a', rect: { x: 2e6, y: 0, w: 1, h: 1 } })?.rect).toBeUndefined();
    expect(sanitizeTarget({ id: 'a', rect: { x: -5, y: 0, w: 0, h: 1 } })?.rect).toEqual({ x: -5, y: 0, w: 0, h: 1 });
  });
  test('id / path 無しは null（rect のみも不可）', () => {
    expect(sanitizeTarget({ rect: { x: 0, y: 0, w: 1, h: 1 } })).toBeNull();
    expect(sanitizeTarget({ path: 'View/Text' })).toEqual({ platform: 'react-native', path: 'View/Text' });
  });
  test('id 超過 (129) / 型違いは null', () => {
    expect(sanitizeTarget({ id: 'x'.repeat(129) })).toBeNull();
    expect(sanitizeTarget({ id: 'x'.repeat(128) })?.id).toHaveLength(128);
    expect(sanitizeTarget({ id: 123 })).toBeNull();
    expect(sanitizeTarget('x')).toBeNull();
  });
  test('screen: http/https 以外の scheme 付きは screen だけ捨てて target は残す', () => {
    expect(sanitizeTarget({ id: 'a', screen: 'Settings:Profile' })).toEqual({ platform: 'react-native', id: 'a' });
    expect(sanitizeTarget({ id: 'a', screen: 'myapp://home' })?.screen).toBeUndefined();
    expect(sanitizeTarget({ id: 'a', screen: 'https://example.com/x' })?.screen).toBe('https://example.com/x');
    expect(sanitizeTarget({ id: 'a', screen: 'Settings' })?.screen).toBe('Settings');
    expect(sanitizeTarget({ id: 'a', screen: 'x'.repeat(513) })?.screen).toBeUndefined();
  });
  test('platform は react-native に上書き', () => {
    expect(sanitizeTarget({ platform: 'ios', id: 'a' })?.platform).toBe('react-native');
  });
});

test('native が返す unavailable / already_picking の code をそのまま伝える', async () => {
  for (const code of ['unavailable', 'already_picking'] as const) {
    pick.mockRejectedValue(Object.assign(new Error('x'), { code }));
    await expect(pickTarget()).rejects.toMatchObject({ code });
  }
});

test('options.screen もサニタイズする（制御文字除去・trim・512 上限・http/https 以外の scheme 除外）', async () => {
  pick.mockResolvedValue({ id: 'a' });
  expect((await pickTarget({ screen: ' Che\u0000ckout ' }))?.screen).toBe('Checkout');
  expect((await pickTarget({ screen: 'Settings:Profile' }))?.screen).toBeUndefined();
  expect((await pickTarget({ screen: 'x'.repeat(513) }))?.screen).toBeUndefined();
  expect((await pickTarget({ screen: 'https://x.test/a' }))?.screen).toBe('https://x.test/a');
});
