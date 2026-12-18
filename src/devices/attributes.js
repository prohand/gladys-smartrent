// -----------------------------------------------------------------------------
// Parsing of the SmartRent attribute values.
//
// SmartRent sends every attribute as a string — "true", "72.0", "heat" — and
// "None" (or nothing) when the device has no reading yet. These helpers turn
// them into the values Gladys stores, or `null` when there is nothing to
// publish.
// -----------------------------------------------------------------------------

export function isMissing(value) {
  return value === undefined || value === null || value === '' || value === 'None';
}

/** "true"/"false" (or a real boolean) -> 1/0, `null` when unknown. */
export function parseBinary(value) {
  if (isMissing(value)) return null;
  if (value === true || value === 'true' || value === '1' || value === 1) return 1;
  if (value === false || value === 'false' || value === '0' || value === 0) return 0;
  return null;
}

/** "72.0" -> 72, `null` when unknown. */
export function parseNumber(value) {
  if (isMissing(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** A text value, `null` when unknown. */
export function parseText(value) {
  if (isMissing(value)) return null;
  return String(value);
}

/** The attributes of a SmartRent device as a `{ name: state }` object. */
export function attributeMap(device) {
  const map = {};
  for (const attribute of device?.attributes ?? []) {
    if (attribute?.name !== undefined) {
      map[attribute.name] = attribute.state ?? attribute.last_read_state ?? attribute.value;
    }
  }
  return map;
}

/** The value of one attribute of a SmartRent device. */
export function attributeValue(device, name) {
  return attributeMap(device)[name];
}

/** Update (or add) one attribute of a cached SmartRent device, in place. */
export function setAttribute(device, name, state) {
  if (!Array.isArray(device.attributes)) {
    device.attributes = [];
  }
  const attribute = device.attributes.find((entry) => entry?.name === name);
  if (attribute) {
    attribute.state = state;
  } else {
    device.attributes.push({ name, state });
  }
}
