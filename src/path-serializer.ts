import { ParameterObject } from './types/client';

const enc = (value: any): string => encodeURIComponent(String(value));

/**
 * Serializes a path parameter according to OpenAPI 3.0 specification
 *
 * Individual values, array items, object keys/values and matrix parameter
 * names are percent-encoded, while the structural delimiters added by the
 * styles below (`,`, `.`, `;` and `=`) are left unescaped.
 *
 * @param param - The parameter definition from OpenAPI spec
 * @param name - The parameter name
 * @param value - The parameter value (can be primitive, array, or object)
 * @returns The serialized path segment for the parameter
 */
export const serializePathParameter = (param: ParameterObject | undefined, name: string, value: any): string => {
  // Get style and explode from parameter definition with defaults
  // Per OpenAPI spec: default style for path is 'simple', default explode is false
  const style = param?.style || 'simple';
  const explode = param?.explode !== undefined ? param.explode : false;

  // Per RFC 6570 §§2.3 and 3.2.1, empty arrays and objects expand to an empty string
  if (
    (Array.isArray(value) && value.length === 0) ||
    (value !== null && typeof value === 'object' && Object.keys(value).length === 0)
  ) {
    return '';
  }

  // Handle arrays
  if (Array.isArray(value)) {
    return serializeArrayParameter(name, value, style, explode);
  }

  // Handle objects (null is handled as a primitive value below)
  if (value !== null && typeof value === 'object') {
    return serializeObjectParameter(name, value, style, explode);
  }

  // Handle primitive values (also covers null and undefined)
  return serializePrimitiveParameter(name, value, style);
};

/**
 * Serializes a primitive path parameter
 */
const serializePrimitiveParameter = (name: string, value: any, style: string): string => {
  switch (style) {
    case 'label':
      // label: .5
      return value === '' ? '.' : `.${enc(value)}`;

    case 'matrix':
      // matrix: ;id=5
      return value === '' ? `;${enc(name)}` : `;${enc(name)}=${enc(value)}`;

    default:
      // simple (default): 5
      return enc(value);
  }
};

/**
 * Serializes an array path parameter
 */
const serializeArrayParameter = (name: string, value: any[], style: string, explode: boolean): string => {
  switch (style) {
    case 'label':
      // label explode=false: .3,4,5 | label explode=true: .3.4.5
      return `.${value.map(enc).join(explode ? '.' : ',')}`;

    case 'matrix':
      if (explode) {
        // matrix explode=true: ;id=3;id=4;id=5 (empty-string items omit = per RFC 6570 §3.2.1)
        return value.map((item) => (item === '' ? `;${enc(name)}` : `;${enc(name)}=${enc(item)}`)).join('');
      }
      // matrix explode=false: ;id=3,4,5
      return `;${enc(name)}=${value.map(enc).join(',')}`;

    default:
      // simple (default): 3,4,5 (same for explode true and false)
      return value.map(enc).join(',');
  }
};

/**
 * Serializes an object path parameter
 */
const serializeObjectParameter = (
  name: string,
  value: Record<string, any>,
  style: string,
  explode: boolean,
): string => {
  const keys = Object.keys(value);

  switch (style) {
    case 'label':
      if (explode) {
        // label explode=true: .role=admin.firstName=Alex (empty-string values omit = per RFC 6570 §3.2.1)
        return `.${keys.map((key) => (value[key] === '' ? enc(key) : `${enc(key)}=${enc(value[key])}`)).join('.')}`;
      }
      // label explode=false: .role,admin,firstName,Alex
      return `.${serializedPairs(value, keys).join(',')}`;

    case 'matrix':
      if (explode) {
        // matrix explode=true: ;role=admin;firstName=Alex (empty-string values omit = per RFC 6570 §3.2.1)
        return keys.map((key) => (value[key] === '' ? `;${enc(key)}` : `;${enc(key)}=${enc(value[key])}`)).join('');
      }
      // matrix explode=false: ;id=role,admin,firstName,Alex
      return `;${enc(name)}=${serializedPairs(value, keys).join(',')}`;

    default:
      if (explode) {
        // simple explode=true: role=admin,firstName=Alex (empty-string values omit = per RFC 6570 §3.2.1)
        return keys.map((key) => (value[key] === '' ? enc(key) : `${enc(key)}=${enc(value[key])}`)).join(',');
      }
      // simple explode=false (default): role,admin,firstName,Alex
      return serializedPairs(value, keys).join(',');
  }
};

/**
 * Serializes object entries as alternating encoded keys and values: role,admin,firstName,Alex
 */
const serializedPairs = (value: Record<string, any>, keys: string[]): string[] => {
  const pairs: string[] = [];
  for (const key of keys) {
    pairs.push(enc(key));
    pairs.push(enc(value[key]));
  }
  return pairs;
};
