import { describe, expect, it } from 'vitest';
import { measureWebmTiming } from './webmTiming.mjs';

const ebmlId = '1a45dfa3';
const segmentId = '18538067';
const clusterId = '1f43b675';

function element(id, data, unknownSize = false) {
  const size = unknownSize ? [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]
    : data.length < 127 ? [0x80 + data.length] : [0x40 + (data.length >> 8), data.length & 0xff];
  return Buffer.concat([Buffer.from(id, 'hex'), Buffer.from(size), data]);
}

function master(id, children, unknownSize = false) {
  return element(id, Buffer.concat(children), unknownSize);
}

function uint(id, value) {
  const hex = value.toString(16);
  return element(id, Buffer.from(hex.length % 2 ? `0${hex}` : hex, 'hex'));
}

function track(number, type) {
  return master('ae', [uint('d7', number), uint('83', type)]);
}

function block(trackNumber, offset, { group = false, laced = false, invisible = false } = {}) {
  const trackBytes = trackNumber < 127 ? 1 : 2;
  const data = Buffer.alloc(trackBytes + 4);
  if (trackBytes === 1) data[0] = 0x80 + trackNumber;
  else data.writeUInt16BE(0x4000 + trackNumber, 0);
  data.writeInt16BE(offset, trackBytes);
  data[trackBytes + 2] = (laced ? 0x02 : 0) | (invisible ? 0x08 : 0);
  return group ? master('a0', [element('a1', data)]) : element('a3', data);
}

function cluster(timestamp, blocks, unknownSize = false) {
  return master(clusterId, [uint('e7', timestamp), ...blocks], unknownSize);
}

function webm(children, { trackEntries = [track(1, 1)], scale, duration, unknownSize = false } = {}) {
  const header = master(ebmlId, [element('4282', Buffer.from('webm'))]);
  const fields = scale === undefined ? [] : [uint('2ad7b1', scale)];
  if (duration !== undefined) {
    const ticks = Buffer.alloc(8);
    ticks.writeDoubleBE(duration);
    fields.push(element('4489', ticks));
  }
  const info = master('1549a966', fields);
  return Buffer.concat([header, master(segmentId, [info, master('1654ae6b', trackEntries), ...children], unknownSize)]);
}

describe('measureWebmTiming', () => {
  it('uses the video track timestamps across clusters of unknown size', () => {
    const video = 129;
    const buffer = webm([
      cluster(100, [block(video, 0), block(2, 5, { laced: true }), block(video, -33)], true),
      cluster(200, [block(video, -67), block(video, 5188, { group: true })]),
    ], { trackEntries: [track(2, 2), track(video, 1)], unknownSize: true });

    expect(measureWebmTiming(buffer)).toEqual({
      frameCount: 4,
      averageFps: 3000 / 5321,
      firstFrameMs: 67,
      lastFrameMs: 5388,
      maxGapMs: 5255,
      largestGap: { startMs: 133, endMs: 5388 },
      p95GapMs: 5255,
      gapsOver100Ms: 1,
    });
  });

  it('applies the timestamp scale and counts only gaps strictly over 100 ms', () => {
    const buffer = webm([cluster(5, [block(1, 0), block(1, 50), block(1, 101)])], { scale: 2_000_000 });

    expect(measureWebmTiming(buffer)).toMatchObject({
      frameCount: 3,
      averageFps: 2000 / 202,
      firstFrameMs: 10,
      lastFrameMs: 212,
      p95GapMs: 102,
      gapsOver100Ms: 1,
    });
  });

  it('distinguishes an isolated gap from typical cadence and ignores invisible blocks', () => {
    const regular = Array.from({ length: 20 }, (_, index) => block(1, index * 33));
    const buffer = webm([cluster(0, [...regular, block(1, 1000, { invisible: true }), block(1, 1200)])]);

    expect(measureWebmTiming(buffer)).toMatchObject({
      frameCount: 21,
      largestGap: { startMs: 627, endMs: 1200 },
      maxGapMs: 573,
      p95GapMs: 33,
      gapsOver100Ms: 1,
    });
  });

  it('rejects a truncated element instead of treating it as a valid recording', () => {
    const buffer = webm([cluster(0, [block(1, 0), block(1, 33)])]);

    expect(() => measureWebmTiming(buffer.subarray(0, -1))).toThrow(/élément tronqué/i);
  });

  it('rejects a recording without a video track or enough video timestamps', () => {
    const audioOnly = webm([cluster(0, [block(2, 0), block(2, 33)])], { trackEntries: [track(2, 2)] });

    expect(() => measureWebmTiming(audioOnly)).toThrow(/aucune piste vidéo/i);
    expect(() => measureWebmTiming(webm([cluster(0, [block(1, 0)])]))).toThrow(/deux horodatages/i);
  });

  it('rejects grouped video frames without individual block timestamps', () => {
    const buffer = webm([cluster(0, [block(1, 0), block(1, 33, { laced: true })])]);

    expect(() => measureWebmTiming(buffer)).toThrow(/lacing/i);
  });
});

describe('fixed-step capture at 30 fps', () => {
  const times = Array.from({ length: 300 }, (_, i) => Math.round(i * 1000 / 30));
  const encode = (pts, duration = 10000) => webm([cluster(0, pts.map(t => block(1, t)))], { duration });

  it('accepts 10 seconds with alternating 33 and 34 ms intervals', () => {
    expect(measureWebmTiming(encode(times), 300)).toMatchObject({
      frameCount: 300, maxGapMs: 34, durationMs: 10000, gapsOver100Ms: 0,
    });
  });
  it('fails on dropped frames, duplicate timestamps, drift and a wrong duration', () => {
    expect(() => measureWebmTiming(encode(times.slice(1)), 300)).toThrow(/299 images/);
    for (const offset of [times[19], times[20] + 2]) {
      const bad = times.slice();
      bad[20] = offset;
      expect(() => measureWebmTiming(encode(bad), 300)).toThrow(/Cadence/);
    }
    expect(() => measureWebmTiming(encode(times, 9950), 300)).toThrow(/Durée/);
  });
});
