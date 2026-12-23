import { describe, expect, it } from 'vitest';
import {
  installTextCodec,
  LynxTextDecoder,
  LynxTextEncoder,
} from './index.js';

const platformEncode = (text: string) => new TextEncoder().encode(text);

describe('web-standards LynxTextEncoder & LynxTextDecoder', () => {
  it('encodes ASCII, multi-byte CJK, 4-byte emoji, and lone surrogates identically to platform TextEncoder', () => {
    const encoder = new LynxTextEncoder();
    expect(encoder.encoding).toBe('utf-8');
    expect(encoder.encode()).toEqual(new Uint8Array(0));

    for (const sample of [
      '',
      'hello world',
      'café ✓',
      '你好 Lynx 🚀 AI流式',
      '{"msg":"汉字与emoji 🎉🔥"}',
      'lone \ud800 high',
      'lone \udc00 low',
      'swapped \udc00\ud800',
      'ends high \ud83d',
      '流'.repeat(10_000),
    ]) {
      expect(encoder.encode(sample)).toEqual(platformEncode(sample));
    }
  });

  it('supports encodeInto stopping cleanly before incomplete multi-byte characters', () => {
    const encoder = new LynxTextEncoder();

    const dest4 = new Uint8Array(4);
    expect(encoder.encodeInto('a✓b', dest4)).toEqual({ read: 2, written: 4 });
    expect(dest4).toEqual(platformEncode('a✓'));

    // 4-byte emoji cannot fit in 3 bytes
    expect(encoder.encodeInto('🚀', new Uint8Array(3))).toEqual({
      read: 0,
      written: 0,
    });

    // 3-byte Chinese char '你' + '好' into 5 bytes fits only '你' (3 bytes)
    const dest5 = new Uint8Array(5);
    expect(encoder.encodeInto('你好', dest5)).toEqual({ read: 1, written: 3 });
    expect(dest5.subarray(0, 3)).toEqual(platformEncode('你'));
  });

  it('decodes 3-byte Chinese and 4-byte emoji split across 1-byte and 2-byte streaming chunks', () => {
    const encoder = new LynxTextEncoder();
    const sample = '你好 Lynx 🚀 AI流式';
    const bytes = encoder.encode(sample);

    // 1-byte chunks splitting every 3-byte Chinese char and 4-byte emoji
    const decoder1 = new LynxTextDecoder('utf-8');
    let out1 = '';
    for (let i = 0; i < bytes.length; i++) {
      out1 += decoder1.decode(bytes.subarray(i, i + 1), { stream: true });
    }
    out1 += decoder1.decode();
    expect(out1).toBe(sample);

    // 2-byte chunks splitting across multi-byte codepoints
    const decoder2 = new LynxTextDecoder('utf-8');
    let out2 = '';
    for (let i = 0; i < bytes.length; i += 2) {
      out2 += decoder2.decode(bytes.subarray(i, i + 2), { stream: true });
    }
    out2 += decoder2.decode();
    expect(out2).toBe(sample);
  });

  it('handles buffers, ArrayBufferViews, slices > 8192 bytes, and invalid UTF-8 sequences', () => {
    const decoder = new LynxTextDecoder();
    expect(decoder.encoding).toBe('utf-8');
    expect(decoder.fatal).toBe(false);
    expect(decoder.ignoreBOM).toBe(false);

    const bytes = platformEncode('xx你好🚀');
    expect(decoder.decode(bytes)).toBe('xx你好🚀');
    expect(decoder.decode(bytes.buffer)).toBe('xx你好🚀');
    expect(decoder.decode(new DataView(bytes.buffer, 2))).toBe('你好🚀');
    expect(decoder.decode()).toBe('');

    const longText = `${'a'.repeat(8190)}你好🚀${'字'.repeat(4000)}`;
    expect(decoder.decode(platformEncode(longText))).toBe(longText);

    // Truncated stream ends with U+FFFD on flush
    const trunc = new LynxTextDecoder();
    expect(trunc.decode(new Uint8Array([0xe4, 0xbd]), { stream: true })).toBe(
      '',
    );
    expect(trunc.decode()).toBe('\ufffd');

    // Invalid sequences match platform TextDecoder
    const platform = new TextDecoder();
    for (const bad of [
      [0x80],
      [0xc0, 0x80],
      [0xe0, 0x80, 0x80],
      [0xed, 0xa0, 0x80],
      [0xf0, 0x80, 0x80, 0x80],
      [0xf4, 0x90, 0x80, 0x80],
      [0x61, 0xe2, 0x9c, 0x62],
    ]) {
      expect(decoder.decode(new Uint8Array(bad))).toBe(
        platform.decode(new Uint8Array(bad)),
      );
    }
  });

  it('enforces UTF-8 labels, fatal mode, BOM stripping, and installTextCodec', () => {
    expect(new LynxTextDecoder(' UTF8 ').encoding).toBe('utf-8');
    expect(() => new LynxTextDecoder('gbk')).toThrow(RangeError);

    const fatalDecoder = new LynxTextDecoder('utf-8', { fatal: true });
    expect(fatalDecoder.fatal).toBe(true);
    expect(() => fatalDecoder.decode(new Uint8Array([0xff]))).toThrow(
      TypeError,
    );
    expect(() => fatalDecoder.decode('not-a-buffer' as never)).toThrow(
      TypeError,
    );

    // BOM stripped once at start of stream (even when split across chunks)
    const bomDecoder = new LynxTextDecoder();
    expect(bomDecoder.decode(new Uint8Array([0xef, 0xbb]), { stream: true })).toBe('');
    expect(bomDecoder.decode(new Uint8Array([0xbf, 0x61]), { stream: true })).toBe('a');
    expect(bomDecoder.decode(new Uint8Array([0xef, 0xbb, 0xbf]), { stream: true })).toBe('\ufeff');
    expect(bomDecoder.decode()).toBe('');

    const keepBom = new LynxTextDecoder('utf-8', { ignoreBOM: true });
    expect(keepBom.decode(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe(
      '\ufeffa',
    );

    const target: Record<string, unknown> = {};
    installTextCodec(target);
    expect(target['TextEncoder']).toBe(LynxTextEncoder);
    expect(target['TextDecoder']).toBe(LynxTextDecoder);

    const custom = () => {};
    target['TextEncoder'] = custom;
    installTextCodec(target);
    expect(target['TextEncoder']).toBe(custom);
    installTextCodec(target, { force: true });
    expect(target['TextEncoder']).toBe(LynxTextEncoder);
  });
});
