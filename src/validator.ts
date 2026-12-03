import type { FieldErrorCode } from './errors';
import type { FeedpulseBlock, FeedpulseForm } from './models';

const CONTROL_ALL = /[\u0000-\u001f\u007f]/g;
const CONTROL_KEEP_WHITESPACE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function check(b: FeedpulseBlock, v: unknown): FieldErrorCode | null {
  switch (b.type) {
    case 'short_text':
    case 'long_text':
      if (typeof v !== 'string') return 'type';
      { // サーバーと同じく制御文字除去（long_text は改行・タブを残す）と trim の後で長さを見る。
        const text = (b.type === 'long_text' ? v.replace(CONTROL_KEEP_WHITESPACE, '') : v.replace(CONTROL_ALL, '')).trim();
        return b.maxLength !== undefined && text.length > b.maxLength ? 'too_long' : null; }
    case 'email':
      if (typeof v !== 'string') return 'type';
      { const text = v.replace(CONTROL_ALL, '').trim();
        if (b.maxLength !== undefined && text.length > b.maxLength) return 'too_long';
        return text.length <= 254 && EMAIL.test(text) ? null : 'invalid_email'; }
    case 'number':
      if (!finite(v)) return 'type';
      if (b.min !== undefined && v < b.min) return 'out_of_range';
      if (b.max !== undefined && v > b.max) return 'out_of_range';
      return null;
    case 'rating':
      if (!finite(v) || !Number.isInteger(v)) return 'type';
      return v < 1 || (b.min !== undefined && v < b.min) || (b.max !== undefined && v > b.max) ? 'out_of_range' : null;
    case 'select':
    case 'radio':
      if (typeof v !== 'string') return 'type';
      return b.options.some((o) => o.value === v) ? null : 'invalid_option';
    case 'checkbox':
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) return 'type';
      return v.every((x) => b.options.some((o) => o.value === x)) ? null : 'invalid_option';
    default:
      return null;
  }
}

/**
 * 項目定義に基づくクライアント側の入力検証。サーバーと同じ語彙で返す。
 * 最終的な判定はサーバー。ここは往復を省くための事前チェック。
 * image / file は検証せず、値をそのままサーバーへ送る。
 */
export function validateFields(form: FeedpulseForm, fields: Record<string, unknown>): Record<string, FieldErrorCode> {
  const errors: Record<string, FieldErrorCode> = {};
  const known = new Set(form.blocks.map((b) => b.id));
  for (const k of Object.keys(fields)) if (!known.has(k)) errors[k] = 'type';
  for (const b of form.blocks) {
    if (b.type === 'image' || b.type === 'file') continue;
    const v = fields[b.id];
    if (isEmpty(v)) {
      if (b.required) errors[b.id] = 'required';
      continue;
    }
    const e = check(b, v);
    if (e) errors[b.id] = e;
  }
  return errors;
}
