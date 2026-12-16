import type { Incident, LiveVehicleState, OccupancyLevel } from '@eden/contracts';

/**
 * Codificador y decodificador binario ligero de Protocol Buffers (Wire Format v2/v3)
 * conforme a la especificación oficial MobilityData / Google `gtfs-realtime.proto` v2.0,
 * sin dependencias externas pesadas.
 */

const WIRE_VARINT = 0;
const WIRE_LENGTH_DELIMITED = 2;
const WIRE_32BIT = 5;

function encodeVarint(value: number | bigint): Buffer {
  let v = typeof value === 'bigint' ? value : BigInt(Math.max(0, Math.trunc(value)));
  const bytes: number[] = [];
  while (v >= 0x80n) {
    bytes.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  bytes.push(Number(v & 0x7fn));
  return Buffer.from(bytes);
}

function encodeTag(fieldNumber: number, wireType: number): Buffer {
  return encodeVarint((fieldNumber << 3) | wireType);
}

function encodeVarintField(fieldNumber: number, value: number | bigint): Buffer {
  return Buffer.concat([encodeTag(fieldNumber, WIRE_VARINT), encodeVarint(value)]);
}

function encodeFloat32Field(fieldNumber: number, value: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeFloatLE(value, 0);
  return Buffer.concat([encodeTag(fieldNumber, WIRE_32BIT), buf]);
}

function encodeBytesField(fieldNumber: number, payload: Buffer): Buffer {
  return Buffer.concat([
    encodeTag(fieldNumber, WIRE_LENGTH_DELIMITED),
    encodeVarint(payload.byteLength),
    payload,
  ]);
}

function encodeStringField(fieldNumber: number, text: string): Buffer {
  return encodeBytesField(fieldNumber, Buffer.from(text, 'utf8'));
}

/**
 * Mapeo hacia enum oficial GTFS-RT `VehiclePosition.OccupancyStatus`:
 * 1 = MANY_SEATS_AVAILABLE, 2 = FEW_SEATS_AVAILABLE, 3 = STANDING_ROOM_ONLY, 5 = FULL
 */
function mapOccupancyToGtfsEnum(occupancy: OccupancyLevel): number {
  switch (occupancy) {
    case 'LOW':
      return 1;
    case 'MODERATE':
      return 2;
    case 'HIGH':
      return 3;
    case 'FULL':
      return 5;
  }
}

/**
 * FeedHeader { 1: string gtfs_realtime_version, 2: Incrementality incrementality (0=FULL_DATASET), 3: uint64 timestamp }
 */
function encodeFeedHeader(timestampSec: number): Buffer {
  return Buffer.concat([
    encodeStringField(1, '2.0'),
    encodeVarintField(2, 0),
    encodeVarintField(3, timestampSec),
  ]);
}

/**
 * TripDescriptor { 1: trip_id, 5: route_id, 6: direction_id }
 */
function encodeTripDescriptor(params: {
  tripId: string;
  routeId: string;
  directionId: 0 | 1;
}): Buffer {
  return Buffer.concat([
    encodeStringField(1, params.tripId),
    encodeStringField(5, params.routeId),
    encodeVarintField(6, params.directionId),
  ]);
}

/**
 * VehicleDescriptor { 1: id, 2: label } (omite license_plate por privacidad ciudadana)
 */
function encodeVehicleDescriptor(vehicleId: string, label: string): Buffer {
  return Buffer.concat([encodeStringField(1, vehicleId), encodeStringField(2, label)]);
}

/**
 * Position { 1: float latitude, 2: float longitude, 3: float bearing, 5: float speed }
 */
function encodePosition(params: {
  latitude: number;
  longitude: number;
  bearingDeg: number;
  speedMps: number;
}): Buffer {
  return Buffer.concat([
    encodeFloat32Field(1, params.latitude),
    encodeFloat32Field(2, params.longitude),
    encodeFloat32Field(3, params.bearingDeg),
    encodeFloat32Field(5, params.speedMps),
  ]);
}

function encodeTranslatedString(text: string, lang = 'es'): Buffer {
  // Translation { 1: string text, 2: string language }
  const translation = Buffer.concat([encodeStringField(1, text), encodeStringField(2, lang)]);
  // TranslatedString { 1: repeated Translation translation }
  return encodeBytesField(1, translation);
}

/**
 * Codifica `vehicle-positions.pb` oficial GTFS-Realtime v2.0.
 * Recibe únicamente vehículos ya filtrados para vista pública (cero unidades con SOS activo).
 */
export function encodeGtfsRtVehiclePositionsProtobuf(
  publicVehicles: readonly LiveVehicleState[],
  timestampSec = Math.floor(Date.now() / 1000),
): Buffer {
  const chunks: Buffer[] = [encodeBytesField(1, encodeFeedHeader(timestampSec))];

  for (const v of publicVehicles) {
    const trip = encodeTripDescriptor({
      tripId: `trip-${v.routeVariantId}`,
      routeId: v.routeId,
      directionId: v.directionId,
    });
    const pos = encodePosition({
      latitude: v.snappedLatitude,
      longitude: v.snappedLongitude,
      bearingDeg: v.headingDeg,
      speedMps: Number((v.speedKmh / 3.6).toFixed(2)),
    });
    const vehDesc = encodeVehicleDescriptor(v.vehicleId, v.economicNumber);
    const recTs = Math.max(0, Math.floor(Date.parse(v.recordedAt) / 1000));

    // VehiclePosition { 1: trip, 2: position, 5: timestamp, 7: stop_id, 8: vehicle, 9: occupancy_status }
    const vpFields: Buffer[] = [
      encodeBytesField(1, trip),
      encodeBytesField(2, pos),
      encodeVarintField(5, recTs),
    ];
    if (v.nextStopId) {
      vpFields.push(encodeStringField(7, v.nextStopId));
    }
    vpFields.push(encodeBytesField(8, vehDesc));
    vpFields.push(encodeVarintField(9, mapOccupancyToGtfsEnum(v.occupancyLevel)));

    // FeedEntity { 1: id, 4: VehiclePosition vehicle }
    const entity = Buffer.concat([
      encodeStringField(1, `vp-${v.vehicleId}`),
      encodeBytesField(4, Buffer.concat(vpFields)),
    ]);
    chunks.push(encodeBytesField(2, entity));
  }

  return Buffer.concat(chunks);
}

/**
 * Codifica `trip-updates.pb` oficial GTFS-Realtime v2.0.
 */
export function encodeGtfsRtTripUpdatesProtobuf(
  publicVehicles: readonly LiveVehicleState[],
  timestampSec = Math.floor(Date.now() / 1000),
): Buffer {
  const chunks: Buffer[] = [encodeBytesField(1, encodeFeedHeader(timestampSec))];

  for (const v of publicVehicles) {
    const trip = encodeTripDescriptor({
      tripId: `trip-${v.routeVariantId}`,
      routeId: v.routeId,
      directionId: v.directionId,
    });
    const vehDesc = encodeVehicleDescriptor(v.vehicleId, v.economicNumber);
    const recTs = Math.max(0, Math.floor(Date.parse(v.recordedAt) / 1000));

    const tuFields: Buffer[] = [encodeBytesField(1, trip)];

    for (const s of v.upcomingStops.slice(0, 6)) {
      const arrEpochSec = Math.max(0, Math.floor(Date.parse(s.estimatedArrivalAt) / 1000));
      // StopTimeEvent { 2: int64 time, 3: int32 uncertainty }
      const arrivalEvent = Buffer.concat([
        encodeVarintField(2, arrEpochSec),
        encodeVarintField(3, Math.max(0, Math.round(s.uncertaintySeconds))),
      ]);
      // StopTimeUpdate { 1: uint32 stop_sequence, 2: StopTimeEvent arrival, 4: string stop_id }
      const stu = Buffer.concat([
        encodeVarintField(1, s.stopSequence),
        encodeBytesField(2, arrivalEvent),
        encodeStringField(4, s.stopId),
      ]);
      tuFields.push(encodeBytesField(2, stu));
    }

    tuFields.push(encodeBytesField(3, vehDesc));
    tuFields.push(encodeVarintField(4, recTs));

    // FeedEntity { 1: id, 3: TripUpdate trip_update }
    const entity = Buffer.concat([
      encodeStringField(1, `tu-${v.shiftId}`),
      encodeBytesField(3, Buffer.concat(tuFields)),
    ]);
    chunks.push(encodeBytesField(2, entity));
  }

  return Buffer.concat(chunks);
}

/**
 * Codifica `service-alerts.pb` oficial GTFS-Realtime v2.0.
 */
export function encodeGtfsRtServiceAlertsProtobuf(
  publicAlerts: readonly Incident[],
  timestampSec = Math.floor(Date.now() / 1000),
): Buffer {
  const chunks: Buffer[] = [encodeBytesField(1, encodeFeedHeader(timestampSec))];

  for (const a of publicAlerts) {
    const startSec = Math.max(0, Math.floor(Date.parse(a.createdAt) / 1000));
    // TimeRange { 1: uint64 start }
    const activePeriod = encodeVarintField(1, startSec);

    // EntitySelector { 1: agency_id, 5: route_id } — En EntitySelector oficial: 1=agency_id, 2=route_id!
    const entitySelector = a.routeId
      ? encodeStringField(2, a.routeId)
      : encodeStringField(1, 'org-semov-edomex');

    // Alert { 1: active_period, 5: informed_entity, 7: effect (7=OTHER_EFFECT), 10: header_text, 11: description_text }
    const alertBuf = Buffer.concat([
      encodeBytesField(1, activePeriod),
      encodeBytesField(5, entitySelector),
      encodeVarintField(7, 7),
      encodeBytesField(10, encodeTranslatedString(a.title, 'es')),
      encodeBytesField(11, encodeTranslatedString(a.description, 'es')),
    ]);

    // FeedEntity { 1: id, 5: Alert alert }
    const entity = Buffer.concat([
      encodeStringField(1, `sa-${a.id}`),
      encodeBytesField(5, alertBuf),
    ]);
    chunks.push(encodeBytesField(2, entity));
  }

  return Buffer.concat(chunks);
}

// ============================================================================
// DECODIFICADOR DE VERIFICACIÓN WIRE-FORMAT (PARA AUDITORÍA E INTEROPERABILIDAD)
// ============================================================================

export interface DecodedGtfsRtSummary {
  header: {
    gtfsRealtimeVersion: string;
    incrementality: number;
    timestamp: number;
  };
  entities: Array<{
    id: string;
    vehicle?: {
      tripId: string;
      routeId: string;
      directionId: number;
      vehicleId: string;
      vehicleLabel: string;
      latitude: number;
      longitude: number;
      bearing: number;
      speed: number;
      timestamp: number;
      stopId?: string;
      occupancyStatus?: number;
    };
    tripUpdate?: {
      tripId: string;
      routeId: string;
      vehicleId: string;
      stopTimeUpdatesCount: number;
    };
    alert?: {
      routeId?: string;
      agencyId?: string;
      headerText: string;
      descriptionText: string;
    };
  }>;
}

function readVarint(buf: Buffer, offset: number): { value: bigint; nextOffset: number } {
  let result = 0n;
  let shift = 0n;
  let pos = offset;
  while (pos < buf.byteLength) {
    const byte = BigInt(buf[pos]!);
    pos += 1;
    result |= (byte & 0x7fn) << shift;
    if ((byte & 0x80n) === 0n) {
      return { value: result, nextOffset: pos };
    }
    shift += 7n;
    if (shift > 70n) {
      throw new Error('PROTOBUF_VARINT_OVERFLOW');
    }
  }
  throw new Error('PROTOBUF_UNEXPECTED_EOF');
}

interface RawProtoField {
  fieldNumber: number;
  wireType: number;
  varint?: bigint;
  bytes?: Buffer;
  float32?: number;
}

function decodeProtoFields(buf: Buffer): RawProtoField[] {
  const fields: RawProtoField[] = [];
  let pos = 0;
  while (pos < buf.byteLength) {
    const tagRes = readVarint(buf, pos);
    pos = tagRes.nextOffset;
    const tag = Number(tagRes.value);
    const fieldNumber = tag >>> 3;
    const wireType = tag & 0x07;

    if (wireType === WIRE_VARINT) {
      const val = readVarint(buf, pos);
      pos = val.nextOffset;
      fields.push({ fieldNumber, wireType, varint: val.value });
    } else if (wireType === WIRE_LENGTH_DELIMITED) {
      const lenRes = readVarint(buf, pos);
      pos = lenRes.nextOffset;
      const len = Number(lenRes.value);
      const slice = buf.subarray(pos, pos + len);
      pos += len;
      fields.push({ fieldNumber, wireType, bytes: slice });
    } else if (wireType === WIRE_32BIT) {
      const fl = buf.readFloatLE(pos);
      pos += 4;
      fields.push({ fieldNumber, wireType, float32: fl });
    } else if (wireType === 1) {
      pos += 8;
    } else {
      throw new Error(`PROTOBUF_UNSUPPORTED_WIRE_TYPE_${wireType}`);
    }
  }
  return fields;
}

function extractFirstTranslationText(translatedStringBuf?: Buffer): string {
  if (!translatedStringBuf) return '';
  const tsFields = decodeProtoFields(translatedStringBuf);
  const tr = tsFields.find((f) => f.fieldNumber === 1 && f.bytes);
  if (!tr?.bytes) return '';
  const trFields = decodeProtoFields(tr.bytes);
  const txt = trFields.find((f) => f.fieldNumber === 1 && f.bytes);
  return txt?.bytes ? txt.bytes.toString('utf8') : '';
}

/**
 * Decodifica un binario `application/x-protobuf` GTFS-Realtime v2.0 para verificar su estructura e invariantes.
 */
export function decodeGtfsRealtimeProtobuf(buffer: Buffer): DecodedGtfsRtSummary {
  const top = decodeProtoFields(buffer);
  const headerField = top.find((f) => f.fieldNumber === 1 && f.bytes);
  const headerSub = headerField?.bytes ? decodeProtoFields(headerField.bytes) : [];

  const version =
    headerSub.find((f) => f.fieldNumber === 1 && f.bytes)?.bytes?.toString('utf8') ?? '';
  const incrementality = Number(headerSub.find((f) => f.fieldNumber === 2)?.varint ?? 0n);
  const timestamp = Number(headerSub.find((f) => f.fieldNumber === 3)?.varint ?? 0n);

  const entities: DecodedGtfsRtSummary['entities'] = [];

  for (const ef of top.filter((f) => f.fieldNumber === 2 && f.bytes)) {
    const eSub = decodeProtoFields(ef.bytes!);
    const id = eSub.find((f) => f.fieldNumber === 1 && f.bytes)?.bytes?.toString('utf8') ?? '';
    const item: DecodedGtfsRtSummary['entities'][number] = { id };

    const vpBuf = eSub.find((f) => f.fieldNumber === 4 && f.bytes)?.bytes;
    if (vpBuf) {
      const vpSub = decodeProtoFields(vpBuf);
      const tripSub = decodeProtoFields(
        vpSub.find((f) => f.fieldNumber === 1 && f.bytes)?.bytes ?? Buffer.alloc(0),
      );
      const posSub = decodeProtoFields(
        vpSub.find((f) => f.fieldNumber === 2 && f.bytes)?.bytes ?? Buffer.alloc(0),
      );
      const vehSub = decodeProtoFields(
        vpSub.find((f) => f.fieldNumber === 8 && f.bytes)?.bytes ?? Buffer.alloc(0),
      );

      item.vehicle = {
        tripId: tripSub.find((f) => f.fieldNumber === 1)?.bytes?.toString('utf8') ?? '',
        routeId: tripSub.find((f) => f.fieldNumber === 5)?.bytes?.toString('utf8') ?? '',
        directionId: Number(tripSub.find((f) => f.fieldNumber === 6)?.varint ?? 0n),
        vehicleId: vehSub.find((f) => f.fieldNumber === 1)?.bytes?.toString('utf8') ?? '',
        vehicleLabel: vehSub.find((f) => f.fieldNumber === 2)?.bytes?.toString('utf8') ?? '',
        latitude: posSub.find((f) => f.fieldNumber === 1)?.float32 ?? 0,
        longitude: posSub.find((f) => f.fieldNumber === 2)?.float32 ?? 0,
        bearing: posSub.find((f) => f.fieldNumber === 3)?.float32 ?? 0,
        speed: posSub.find((f) => f.fieldNumber === 5)?.float32 ?? 0,
        timestamp: Number(vpSub.find((f) => f.fieldNumber === 5)?.varint ?? 0n),
        stopId: vpSub.find((f) => f.fieldNumber === 7)?.bytes?.toString('utf8'),
        occupancyStatus:
          vpSub.find((f) => f.fieldNumber === 9)?.varint !== undefined
            ? Number(vpSub.find((f) => f.fieldNumber === 9)!.varint)
            : undefined,
      };
    }

    const tuBuf = eSub.find((f) => f.fieldNumber === 3 && f.bytes)?.bytes;
    if (tuBuf) {
      const tuSub = decodeProtoFields(tuBuf);
      const tripSub = decodeProtoFields(
        tuSub.find((f) => f.fieldNumber === 1 && f.bytes)?.bytes ?? Buffer.alloc(0),
      );
      const vehSub = decodeProtoFields(
        tuSub.find((f) => f.fieldNumber === 3 && f.bytes)?.bytes ?? Buffer.alloc(0),
      );
      item.tripUpdate = {
        tripId: tripSub.find((f) => f.fieldNumber === 1)?.bytes?.toString('utf8') ?? '',
        routeId: tripSub.find((f) => f.fieldNumber === 5)?.bytes?.toString('utf8') ?? '',
        vehicleId: vehSub.find((f) => f.fieldNumber === 1)?.bytes?.toString('utf8') ?? '',
        stopTimeUpdatesCount: tuSub.filter((f) => f.fieldNumber === 2 && f.bytes).length,
      };
    }

    const alBuf = eSub.find((f) => f.fieldNumber === 5 && f.bytes)?.bytes;
    if (alBuf) {
      const alSub = decodeProtoFields(alBuf);
      const ieSub = decodeProtoFields(
        alSub.find((f) => f.fieldNumber === 5 && f.bytes)?.bytes ?? Buffer.alloc(0),
      );
      item.alert = {
        agencyId: ieSub.find((f) => f.fieldNumber === 1)?.bytes?.toString('utf8'),
        routeId: ieSub.find((f) => f.fieldNumber === 2)?.bytes?.toString('utf8'),
        headerText: extractFirstTranslationText(alSub.find((f) => f.fieldNumber === 10)?.bytes),
        descriptionText: extractFirstTranslationText(
          alSub.find((f) => f.fieldNumber === 11)?.bytes,
        ),
      };
    }

    entities.push(item);
  }

  return {
    header: {
      gtfsRealtimeVersion: version,
      incrementality,
      timestamp,
    },
    entities,
  };
}
