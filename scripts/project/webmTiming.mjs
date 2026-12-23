const EBML = {
  header: 0x1a45dfa3,
  segment: 0x18538067,
  info: 0x1549a966,
  timestampScale: 0x2ad7b1,
  tracks: 0x1654ae6b,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  trackType: 0x83,
  trackTimestampScale: 0x23314f,
  codecDelay: 0x56aa,
  cluster: 0x1f43b675,
  timestamp: 0xe7,
  simpleBlock: 0xa3,
  blockGroup: 0xa0,
  block: 0xa1,
};

const segmentChildren = new Set([
  EBML.info, EBML.tracks, EBML.cluster,
  0x114d9b74, // SeekHead
  0x1c53bb6b, // Cues
  0x1941a469, // Attachments
  0x1043a770, // Chapters
  0x1254c367, // Tags
]);

function readVint(buffer, start, end, kind = 'value') {
  const first = buffer[start];
  if (start >= end || !first) throw new Error('WebM illisible : entier EBML invalide.');

  let marker = 0x80;
  let length = 1;
  while (!(first & marker)) {
    marker >>= 1;
    length += 1;
  }

  const next = start + length;
  if (next > end) throw new Error('WebM illisible : entier EBML tronqué.');

  let value = kind === 'id' ? first : first & (marker - 1);
  let unknownSize = kind === 'size' && value === marker - 1;
  for (let offset = start + 1; offset < next; offset += 1) {
    value = value * 256 + buffer[offset];
    unknownSize &&= buffer[offset] === 0xff;
  }
  if (unknownSize) return { value: null, next };
  if (!Number.isSafeInteger(value)) throw new Error('WebM illisible : entier EBML hors limites.');
  return { value, next };
}

function readElement(buffer, start, limit) {
  const id = readVint(buffer, start, limit, 'id');
  const size = readVint(buffer, id.next, limit, 'size');
  if (size.value !== null && size.value > limit - size.next) {
    throw new Error('WebM illisible : élément tronqué.');
  }
  return { id: id.value, start: size.next, end: size.value === null ? null : size.next + size.value };
}

function* children(buffer, parent) {
  for (let offset = parent.start; offset < parent.end;) {
    const element = readElement(buffer, offset, parent.end);
    if (element.end === null) throw new Error('WebM illisible : élément de taille indéterminée.');
    yield element;
    offset = element.end;
  }
}

function readUint(buffer, element) {
  if (element.end - element.start > 8) throw new Error('WebM illisible : entier hors limites.');
  let value = 0;
  for (let offset = element.start; offset < element.end; offset += 1) {
    value = value * 256 + buffer[offset];
  }
  if (!Number.isSafeInteger(value)) throw new Error('WebM illisible : entier hors limites.');
  return value;
}

function readVideoTrack(buffer, tracks) {
  for (const entry of children(buffer, tracks)) {
    if (entry.id !== EBML.trackEntry) continue;
    const fields = new Map([...children(buffer, entry)].map(field => [field.id, field]));
    const type = fields.get(EBML.trackType);
    if (!type || readUint(buffer, type) !== 1) continue;

    const numberField = fields.get(EBML.trackNumber);
    const number = numberField && readUint(buffer, numberField);
    if (!number) throw new Error('WebM illisible : numéro de piste vidéo absent.');

    const trackScale = fields.get(EBML.trackTimestampScale);
    if (trackScale) {
      const length = trackScale.end - trackScale.start;
      const value = length === 4 ? buffer.readFloatBE(trackScale.start)
        : length === 8 ? buffer.readDoubleBE(trackScale.start) : NaN;
      if (value !== 1) throw new Error('Paramètre TrackTimestampScale vidéo non pris en charge.');
    }
    const delay = fields.get(EBML.codecDelay);
    return { number, delayNs: delay ? readUint(buffer, delay) : 0 };
  }
  return undefined;
}

function readBlock(buffer, block) {
  const track = readVint(buffer, block.start, block.end);
  if (track.next + 3 >= block.end) throw new Error('WebM illisible : bloc vidéo ou audio incomplet.');
  const flags = buffer[track.next + 2];
  return {
    track: track.value,
    relativeTimestamp: buffer.readInt16BE(track.next),
    invisible: Boolean(flags & 0x08),
    laced: Boolean(flags & 0x06),
  };
}

function readCluster(buffer, cluster, segmentEnd, blocks) {
  const limit = cluster.end ?? segmentEnd;
  const clusterBlocks = [];
  let timestamp;
  let offset = cluster.start;
  while (offset < limit) {
    const element = readElement(buffer, offset, limit);
    // A Cluster of unknown size ends before the next sibling at Segment level.
    if (cluster.end === null && segmentChildren.has(element.id)) break;
    if (element.end === null) throw new Error('WebM illisible : élément de cluster de taille indéterminée.');

    if (element.id === EBML.timestamp) timestamp = readUint(buffer, element);
    if (element.id === EBML.simpleBlock) clusterBlocks.push(readBlock(buffer, element));
    if (element.id === EBML.blockGroup) {
      const block = [...children(buffer, element)].find(child => child.id === EBML.block);
      if (block) clusterBlocks.push(readBlock(buffer, block));
    }
    offset = element.end;
  }

  if (timestamp === undefined) throw new Error('WebM illisible : horodatage de cluster absent.');
  for (const block of clusterBlocks) {
    if (block.invisible) continue;
    const frameTimestamp = timestamp + block.relativeTimestamp;
    if (!Number.isSafeInteger(frameTimestamp)) throw new Error('WebM illisible : horodatage hors limites.');
    blocks.push({ track: block.track, timestamp: frameTimestamp, laced: block.laced });
  }
  return offset;
}

/**
 * Measure the first video track's presentation timestamps in a Chromium WebM.
 * Reads EBML and Matroska block headers without decoding VP8/VP9 pixel data.
 * A timestamp does not prove that the frame contains a fresh game render.
 */
export function measureWebmTiming(buffer, expectedFrames) {
  const header = readElement(buffer, 0, buffer.length);
  if (header.id !== EBML.header || header.end === null) throw new Error('En-tête EBML absent.');
  const segment = readElement(buffer, header.end, buffer.length);
  if (segment.id !== EBML.segment) throw new Error('Segment WebM absent.');

  const end = segment.end ?? buffer.length;
  const blocks = [];
  let videoTrack;
  let durationTicks;
  let timestampScale = 1_000_000;
  for (let offset = segment.start; offset < end;) {
    const element = readElement(buffer, offset, end);
    if (element.id === EBML.cluster) {
      offset = readCluster(buffer, element, end, blocks);
      continue;
    }
    if (element.end === null) throw new Error('WebM illisible : élément de segment de taille indéterminée.');
    if (element.id === EBML.info) {
      const duration = [...children(buffer, element)].find(child => child.id === 0x4489);
      if (duration) {
        const length = duration.end - duration.start;
        durationTicks = length === 4 ? buffer.readFloatBE(duration.start)
          : length === 8 ? buffer.readDoubleBE(duration.start) : NaN;
      }
      const scale = [...children(buffer, element)].find(child => child.id === EBML.timestampScale);
      if (scale) timestampScale = readUint(buffer, scale);
    }
    if (element.id === EBML.tracks) videoTrack = readVideoTrack(buffer, element);
    offset = element.end;
  }
  if (!videoTrack) throw new Error('Aucune piste vidéo dans le WebM.');
  if (!timestampScale) throw new Error('WebM illisible : échelle d’horodatage nulle.');

  const videoBlocks = blocks.filter(block => block.track === videoTrack.number);
  // Lacing groups multiple video frames under one block timestamp. The
  // Chromium recordings measured here provide one timestamp per video block.
  if (videoBlocks.some(block => block.laced)) throw new Error('Lacing de piste vidéo non pris en charge.');

  const toMs = ticks => ticks * timestampScale / 1_000_000;
  const timestampMs = ticks => toMs(ticks) - videoTrack.delayNs / 1_000_000;
  const timestamps = videoBlocks.map(block => block.timestamp)
    .filter(timestamp => timestampMs(timestamp) >= 0)
    .sort((a, b) => a - b);
  const first = timestamps[0];
  const last = timestamps.at(-1);
  if (timestamps.length < 2 || last <= first) throw new Error('Au moins deux horodatages vidéo distincts sont requis.');

  if (expectedFrames !== undefined) {
    if (timestamps.length !== expectedFrames) {
      throw new Error(`WebM invalide : ${timestamps.length} images sur ${expectedFrames} attendues.`);
    }
    const durationMs = toMs(durationTicks);
    if (!Number.isFinite(durationMs) || Math.abs(durationMs - expectedFrames * 1000 / 30) > 1) {
      throw new Error(`Durée WebM invalide : ${durationMs} ms.`);
    }
    for (const [index, ticks] of timestamps.entries()) {
      if (Math.abs(timestampMs(ticks) - index * 1000 / 30) > 0.51) {
        throw new Error(`Cadence WebM invalide à l’image ${index} : ${timestampMs(ticks)} ms.`);
      }
    }
  }

  const gaps = [];
  let largestGapIndex = 0;
  for (let index = 0; index < timestamps.length - 1; index += 1) {
    const gap = toMs(timestamps[index + 1] - timestamps[index]);
    gaps.push(gap);
    if (gap > gaps[largestGapIndex]) largestGapIndex = index;
  }

  const maxGapMs = gaps[largestGapIndex];
  gaps.sort((a, b) => a - b);
  return {
    ...(durationTicks === undefined ? {} : { durationMs: toMs(durationTicks) }),
    frameCount: timestamps.length,
    averageFps: 1000 * gaps.length / toMs(last - first),
    firstFrameMs: timestampMs(first),
    lastFrameMs: timestampMs(last),
    maxGapMs,
    largestGap: {
      startMs: timestampMs(timestamps[largestGapIndex]),
      endMs: timestampMs(timestamps[largestGapIndex + 1]),
    },
    p95GapMs: gaps[Math.ceil(gaps.length * 0.95) - 1],
    gapsOver100Ms: gaps.filter(gap => gap > 100).length,
  };
}
