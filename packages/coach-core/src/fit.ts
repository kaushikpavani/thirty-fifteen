/**
 * Minimal, standards-compliant Garmin FIT binary file encoder (Protocol 1.0, Profile 21.133).
 * Produces valid .fit cycling activity files uploadable to Strava, Garmin Connect, Intervals.icu, etc.
 * Zero external dependencies.
 */

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0); // 1989-12-31T00:00:00Z

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
];

export function fitCrc16(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const b = bytes[i];
    let tmp = CRC_TABLE[crc & 0x0f];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[b & 0x0f];
    tmp = CRC_TABLE[crc & 0x0f];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(b >> 4) & 0x0f];
  }
  return crc & 0xffff;
}

function toFitTimestamp(dateIso: string): number {
  const ms = Date.parse(dateIso);
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.floor((ms - FIT_EPOCH_MS) / 1000));
}

interface FieldDef {
  num: number;
  size: number;
  baseType: number;
}

// FIT base types
const BT_ENUM = 0x00;
const BT_UINT8 = 0x02;
const BT_UINT16 = 0x84;
const BT_UINT32 = 0x86;

class FitWriter {
  private chunks: number[] = [];

  pushU8(v: number) {
    this.chunks.push(v & 0xff);
  }
  pushU16(v: number) {
    this.chunks.push(v & 0xff, (v >> 8) & 0xff);
  }
  pushU32(v: number) {
    this.chunks.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
  }

  defineMessage(localNum: number, globalMsgNum: number, fields: FieldDef[]) {
    this.pushU8(0x40 | (localNum & 0x0f)); // definition header
    this.pushU8(0); // reserved
    this.pushU8(0); // little endian
    this.pushU16(globalMsgNum);
    this.pushU8(fields.length);
    for (const f of fields) {
      this.pushU8(f.num);
      this.pushU8(f.size);
      this.pushU8(f.baseType);
    }
  }

  writeDataHeader(localNum: number) {
    this.pushU8(localNum & 0x0f);
  }

  toFitBytes(): Uint8Array {
    const dataBytes = new Uint8Array(this.chunks);
    const dataSize = dataBytes.length;
    const header = new Uint8Array(14);
    header[0] = 14; // header size
    header[1] = 0x10; // protocol 1.0
    header[2] = 0x95; // profile 21.133 (low)
    header[3] = 0x08; // profile 21.133 (high)
    header[4] = dataSize & 0xff;
    header[5] = (dataSize >> 8) & 0xff;
    header[6] = (dataSize >> 16) & 0xff;
    header[7] = (dataSize >> 24) & 0xff;
    header[8] = 0x2e; // '.'
    header[9] = 0x46; // 'F'
    header[10] = 0x49; // 'I'
    header[11] = 0x54; // 'T'
    const headerCrc = fitCrc16(header, 0, 12);
    header[12] = headerCrc & 0xff;
    header[13] = (headerCrc >> 8) & 0xff;

    const out = new Uint8Array(14 + dataSize + 2);
    out.set(header, 0);
    out.set(dataBytes, 14);
    const fileCrc = fitCrc16(out, 0, 14 + dataSize);
    out[14 + dataSize] = fileCrc & 0xff;
    out[14 + dataSize + 1] = (fileCrc >> 8) & 0xff;
    return out;
  }
}

export interface FitActivityInput {
  started_at: string;
  duration_s: number;
  distance_m?: number | null;
  avg_power_w?: number | null;
  avg_hr_bpm?: number | null;
  max_hr_bpm?: number | null;
  avg_cadence_rpm?: number | null;
  indoor?: boolean;
  /** Optional 1 Hz samples; when absent, synthetic 10-second records are generated from summary values. */
  power_stream?: number[] | null;
  hr_stream?: number[] | null;
  cadence_stream?: number[] | null;
}

/**
 * Encodes a cycling activity into a valid binary Garmin .fit file.
 */
export function buildFitFile(input: FitActivityInput): Uint8Array {
  const w = new FitWriter();
  const startTs = toFitTimestamp(input.started_at);
  const durationS = Math.max(1, Math.round(input.duration_s));
  const endTs = startTs + durationS;
  const totalDistanceCm = Math.max(0, Math.round((input.distance_m ?? 0) * 100));
  const avgPower = input.avg_power_w != null && input.avg_power_w > 0 ? Math.round(input.avg_power_w) : 0xffff;
  const avgHr = input.avg_hr_bpm != null && input.avg_hr_bpm > 0 ? Math.round(input.avg_hr_bpm) : 0xff;
  const maxHr = input.max_hr_bpm != null && input.max_hr_bpm > 0 ? Math.round(input.max_hr_bpm) : avgHr;
  const avgCadence = input.avg_cadence_rpm != null && input.avg_cadence_rpm > 0 ? Math.round(input.avg_cadence_rpm) : 0xff;

  // 1. file_id (global 0)
  w.defineMessage(0, 0, [
    { num: 0, size: 1, baseType: BT_ENUM }, // type = 4 (activity)
    { num: 1, size: 2, baseType: BT_UINT16 }, // manufacturer = 255 (development)
    { num: 2, size: 2, baseType: BT_UINT16 }, // product = 3015
    { num: 4, size: 4, baseType: BT_UINT32 }, // time_created
  ]);
  w.writeDataHeader(0);
  w.pushU8(4);
  w.pushU16(255);
  w.pushU16(3015);
  w.pushU32(startTs);

  // 2. event (global 21) - timer start/stop
  w.defineMessage(1, 21, [
    { num: 253, size: 4, baseType: BT_UINT32 }, // timestamp
    { num: 0, size: 1, baseType: BT_ENUM }, // event = 0 (timer)
    { num: 1, size: 1, baseType: BT_ENUM }, // event_type (0=start, 4=stop_all)
  ]);
  w.writeDataHeader(1);
  w.pushU32(startTs);
  w.pushU8(0);
  w.pushU8(0);

  // 3. record (global 20)
  w.defineMessage(2, 20, [
    { num: 253, size: 4, baseType: BT_UINT32 }, // timestamp
    { num: 5, size: 4, baseType: BT_UINT32 }, // distance (cm, scale 100)
    { num: 3, size: 1, baseType: BT_UINT8 }, // heart_rate (bpm)
    { num: 4, size: 1, baseType: BT_UINT8 }, // cadence (rpm)
    { num: 7, size: 2, baseType: BT_UINT16 }, // power (watts)
  ]);

  const hasStreams = (input.power_stream?.length ?? 0) > 0 || (input.hr_stream?.length ?? 0) > 0;
  const step = hasStreams ? 1 : Math.max(1, Math.min(10, Math.ceil(durationS / 360)));
  const totalSteps = Math.max(1, Math.floor(durationS / step));

  for (let i = 0; i <= totalSteps; i++) {
    const sec = Math.min(durationS, i * step);
    const ts = startTs + sec;
    const dist = durationS > 0 ? Math.round((totalDistanceCm * sec) / durationS) : 0;
    const pVal =
      input.power_stream && sec < input.power_stream.length
        ? Math.max(0, Math.min(65534, Math.round(input.power_stream[sec])))
        : avgPower;
    const hVal =
      input.hr_stream && sec < input.hr_stream.length
        ? Math.max(0, Math.min(254, Math.round(input.hr_stream[sec])))
        : avgHr;
    const cVal =
      input.cadence_stream && sec < input.cadence_stream.length
        ? Math.max(0, Math.min(254, Math.round(input.cadence_stream[sec])))
        : avgCadence;

    w.writeDataHeader(2);
    w.pushU32(ts);
    w.pushU32(dist);
    w.pushU8(hVal);
    w.pushU8(cVal);
    w.pushU16(pVal);
  }

  // Stop timer event
  w.writeDataHeader(1);
  w.pushU32(endTs);
  w.pushU8(0);
  w.pushU8(4);

  // 4. lap (global 19)
  w.defineMessage(3, 19, [
    { num: 253, size: 4, baseType: BT_UINT32 }, // timestamp
    { num: 2, size: 4, baseType: BT_UINT32 }, // start_time
    { num: 7, size: 4, baseType: BT_UINT32 }, // total_elapsed_time (ms)
    { num: 8, size: 4, baseType: BT_UINT32 }, // total_timer_time (ms)
    { num: 9, size: 4, baseType: BT_UINT32 }, // total_distance (cm)
    { num: 15, size: 1, baseType: BT_UINT8 }, // avg_heart_rate
    { num: 16, size: 1, baseType: BT_UINT8 }, // max_heart_rate
    { num: 19, size: 2, baseType: BT_UINT16 }, // avg_power
  ]);
  w.writeDataHeader(3);
  w.pushU32(endTs);
  w.pushU32(startTs);
  w.pushU32(durationS * 1000);
  w.pushU32(durationS * 1000);
  w.pushU32(totalDistanceCm);
  w.pushU8(avgHr);
  w.pushU8(maxHr);
  w.pushU16(avgPower);

  // 5. session (global 18)
  w.defineMessage(4, 18, [
    { num: 253, size: 4, baseType: BT_UINT32 }, // timestamp
    { num: 2, size: 4, baseType: BT_UINT32 }, // start_time
    { num: 5, size: 1, baseType: BT_ENUM }, // sport = 2 (cycling)
    { num: 6, size: 1, baseType: BT_ENUM }, // sub_sport (6=indoor_cycling, 7=road)
    { num: 7, size: 4, baseType: BT_UINT32 }, // total_elapsed_time (ms)
    { num: 8, size: 4, baseType: BT_UINT32 }, // total_timer_time (ms)
    { num: 9, size: 4, baseType: BT_UINT32 }, // total_distance (cm)
    { num: 16, size: 1, baseType: BT_UINT8 }, // avg_heart_rate
    { num: 17, size: 1, baseType: BT_UINT8 }, // max_heart_rate
    { num: 20, size: 2, baseType: BT_UINT16 }, // avg_power
  ]);
  w.writeDataHeader(4);
  w.pushU32(endTs);
  w.pushU32(startTs);
  w.pushU8(2);
  w.pushU8(input.indoor ? 6 : 7);
  w.pushU32(durationS * 1000);
  w.pushU32(durationS * 1000);
  w.pushU32(totalDistanceCm);
  w.pushU8(avgHr);
  w.pushU8(maxHr);
  w.pushU16(avgPower);

  // 6. activity (global 34)
  w.defineMessage(5, 34, [
    { num: 253, size: 4, baseType: BT_UINT32 }, // timestamp
    { num: 0, size: 4, baseType: BT_UINT32 }, // total_timer_time (ms)
    { num: 1, size: 2, baseType: BT_UINT16 }, // num_sessions = 1
    { num: 2, size: 1, baseType: BT_ENUM }, // type = 0 (manual)
    { num: 3, size: 1, baseType: BT_ENUM }, // event = 26 (activity)
    { num: 4, size: 1, baseType: BT_ENUM }, // event_type = 1 (stop)
  ]);
  w.writeDataHeader(5);
  w.pushU32(endTs);
  w.pushU32(durationS * 1000);
  w.pushU16(1);
  w.pushU8(0);
  w.pushU8(26);
  w.pushU8(1);

  return w.toFitBytes();
}

export interface FitVerification {
  valid: boolean;
  headerSize: number;
  dataSize: number;
  signature: string;
  headerCrcValid: boolean;
  fileCrcValid: boolean;
}

export function verifyFitFile(bytes: Uint8Array): FitVerification {
  if (bytes.length < 16) {
    return { valid: false, headerSize: 0, dataSize: 0, signature: '', headerCrcValid: false, fileCrcValid: false };
  }
  const headerSize = bytes[0];
  const dataSize = bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24);
  const signature = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  const expectedHeaderCrc = bytes[12] | (bytes[13] << 8);
  const actualHeaderCrc = fitCrc16(bytes, 0, 12);
  const headerCrcValid = expectedHeaderCrc === actualHeaderCrc;

  const expectedFileCrc = bytes[bytes.length - 2] | (bytes[bytes.length - 1] << 8);
  const actualFileCrc = fitCrc16(bytes, 0, bytes.length - 2);
  const fileCrcValid = expectedFileCrc === actualFileCrc;

  const valid =
    headerSize === 14 &&
    signature === '.FIT' &&
    bytes.length === headerSize + dataSize + 2 &&
    headerCrcValid &&
    fileCrcValid;

  return { valid, headerSize, dataSize, signature, headerCrcValid, fileCrcValid };
}
