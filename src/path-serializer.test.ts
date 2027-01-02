import { serializePathParameter } from './path-serializer';
import { ParameterObject } from './types/client';

const param = (style?: string, explode?: boolean): ParameterObject =>
  ({ name: 'id', in: 'path', style, explode }) as ParameterObject;

describe('serializePathParameter', () => {
  describe('style: simple (default)', () => {
    test('serializes a primitive value with default style and explode', () => {
      expect(serializePathParameter(undefined, 'id', 5)).toEqual('5');
      expect(serializePathParameter(param('simple'), 'id', 'hello')).toEqual('hello');
      expect(serializePathParameter(param('simple', false), 'id', 5)).toEqual('5');
      expect(serializePathParameter(param('simple', true), 'id', 5)).toEqual('5');
    });

    test('serializes an empty string primitive as empty', () => {
      expect(serializePathParameter(param('simple'), 'id', '')).toEqual('');
    });

    test('serializes null and undefined as their string names', () => {
      expect(serializePathParameter(param('simple'), 'id', null)).toEqual('null');
      expect(serializePathParameter(param('simple'), 'id', undefined)).toEqual('undefined');
      expect(serializePathParameter(undefined, 'id', undefined)).toEqual('undefined');
    });

    test('percent-encodes special characters in primitive values', () => {
      expect(serializePathParameter(param('simple'), 'id', 'a b/c%d')).toEqual('a%20b%2Fc%25d');
      expect(serializePathParameter(param('simple'), 'id', '$&')).toEqual('%24%26');
      expect(serializePathParameter(param('simple'), 'id', 'a,b;c=d')).toEqual('a%2Cb%3Bc%3Dd');
    });

    test('serializes arrays as comma-separated for both explode values', () => {
      expect(serializePathParameter(param('simple', false), 'id', [3, 4, 5])).toEqual('3,4,5');
      expect(serializePathParameter(param('simple', true), 'id', [3, 4, 5])).toEqual('3,4,5');
      expect(serializePathParameter(param('simple'), 'id', [3, 4, 5])).toEqual('3,4,5');
    });

    test('serializes an empty array as empty', () => {
      expect(serializePathParameter(param('simple', false), 'id', [])).toEqual('');
      expect(serializePathParameter(param('simple', true), 'id', [])).toEqual('');
    });

    test('percent-encodes array items while leaving separator commas unescaped', () => {
      expect(serializePathParameter(param('simple', false), 'id', ['a b', 'c/d'])).toEqual('a%20b,c%2Fd');
    });

    test('serializes objects with explode: false as comma-separated key-value pairs', () => {
      const value = { role: 'admin', firstName: 'Alex' };
      expect(serializePathParameter(param('simple', false), 'id', value)).toEqual('role,admin,firstName,Alex');
      expect(serializePathParameter(param('simple'), 'id', value)).toEqual('role,admin,firstName,Alex');
    });

    test('serializes objects with explode: true as comma-separated key=value pairs', () => {
      const value = { role: 'admin', firstName: 'Alex' };
      expect(serializePathParameter(param('simple', true), 'id', value)).toEqual('role=admin,firstName=Alex');
    });

    test('serializes an exploded object with an empty-string value as just the key', () => {
      expect(serializePathParameter(param('simple', true), 'id', { role: '', firstName: 'Alex' })).toEqual(
        'role,firstName=Alex',
      );
    });

    test('serializes an empty object as empty', () => {
      expect(serializePathParameter(param('simple', false), 'id', {})).toEqual('');
      expect(serializePathParameter(param('simple', true), 'id', {})).toEqual('');
    });

    test('percent-encodes object keys and values while leaving structural delimiters unescaped', () => {
      expect(serializePathParameter(param('simple', false), 'id', { 'a b': 'c/d' })).toEqual('a%20b,c%2Fd');
      expect(serializePathParameter(param('simple', true), 'id', { 'a b': 'c/d' })).toEqual('a%20b=c%2Fd');
    });

    test('treats an unknown style as simple', () => {
      expect(serializePathParameter(param('form', false), 'id', [3, 4, 5])).toEqual('3,4,5');
      expect(serializePathParameter(param('form', true), 'id', { role: 'admin' })).toEqual('role=admin');
    });
  });

  describe('style: label', () => {
    test('serializes a primitive value with a leading dot', () => {
      expect(serializePathParameter(param('label'), 'id', 5)).toEqual('.5');
      expect(serializePathParameter(param('label', true), 'id', 5)).toEqual('.5');
    });

    test('serializes an empty string primitive as a single dot', () => {
      expect(serializePathParameter(param('label'), 'id', '')).toEqual('.');
    });

    test('percent-encodes special characters in primitive values', () => {
      expect(serializePathParameter(param('label'), 'id', 'a b/c')).toEqual('.a%20b%2Fc');
    });

    test('serializes arrays with explode: false as dot-prefixed comma-separated values', () => {
      expect(serializePathParameter(param('label', false), 'id', [3, 4, 5])).toEqual('.3,4,5');
      expect(serializePathParameter(param('label'), 'id', [3, 4, 5])).toEqual('.3,4,5');
    });

    test('serializes arrays with explode: true as dot-separated values', () => {
      expect(serializePathParameter(param('label', true), 'id', [3, 4, 5])).toEqual('.3.4.5');
    });

    test('serializes an empty array as empty', () => {
      expect(serializePathParameter(param('label', false), 'id', [])).toEqual('');
      expect(serializePathParameter(param('label', true), 'id', [])).toEqual('');
    });

    test('percent-encodes array items while leaving structural delimiters unescaped', () => {
      expect(serializePathParameter(param('label', false), 'id', ['a b', 'c'])).toEqual('.a%20b,c');
      expect(serializePathParameter(param('label', true), 'id', ['a b', 'c'])).toEqual('.a%20b.c');
    });

    test('serializes objects with explode: false as dot-prefixed comma-separated key-value pairs', () => {
      const value = { role: 'admin', firstName: 'Alex' };
      expect(serializePathParameter(param('label', false), 'id', value)).toEqual('.role,admin,firstName,Alex');
    });

    test('serializes objects with explode: true as dot-separated key=value pairs', () => {
      const value = { role: 'admin', firstName: 'Alex' };
      expect(serializePathParameter(param('label', true), 'id', value)).toEqual('.role=admin.firstName=Alex');
    });

    test('serializes an exploded object with an empty-string value as just the key', () => {
      expect(serializePathParameter(param('label', true), 'id', { role: '', firstName: 'Alex' })).toEqual(
        '.role.firstName=Alex',
      );
    });

    test('serializes an empty object as empty', () => {
      expect(serializePathParameter(param('label', false), 'id', {})).toEqual('');
      expect(serializePathParameter(param('label', true), 'id', {})).toEqual('');
    });

    test('percent-encodes object keys and values while leaving structural delimiters unescaped', () => {
      expect(serializePathParameter(param('label', false), 'id', { 'a b': 'c/d' })).toEqual('.a%20b,c%2Fd');
      expect(serializePathParameter(param('label', true), 'id', { 'a b': 'c/d' })).toEqual('.a%20b=c%2Fd');
    });
  });

  describe('style: matrix', () => {
    test('serializes a primitive value as ;name=value', () => {
      expect(serializePathParameter(param('matrix'), 'id', 5)).toEqual(';id=5');
      expect(serializePathParameter(param('matrix', true), 'id', 5)).toEqual(';id=5');
      expect(serializePathParameter(param('matrix'), 'id', 0)).toEqual(';id=0');
    });

    test('serializes an empty string primitive as ;name', () => {
      expect(serializePathParameter(param('matrix'), 'id', '')).toEqual(';id');
    });

    test('percent-encodes special characters in primitive values and the parameter name', () => {
      expect(serializePathParameter(param('matrix'), 'id', 'a b/c')).toEqual(';id=a%20b%2Fc');
      expect(serializePathParameter(param('matrix'), 'my id', 5)).toEqual(';my%20id=5');
    });

    test('serializes arrays with explode: false as ;name=comma-separated values', () => {
      expect(serializePathParameter(param('matrix', false), 'id', [3, 4, 5])).toEqual(';id=3,4,5');
      expect(serializePathParameter(param('matrix'), 'id', [3, 4, 5])).toEqual(';id=3,4,5');
    });

    test('serializes arrays with explode: true as repeated ;name=value pairs', () => {
      expect(serializePathParameter(param('matrix', true), 'id', [3, 4, 5])).toEqual(';id=3;id=4;id=5');
    });

    test('serializes an exploded array with an empty-string item as ;name without =', () => {
      expect(serializePathParameter(param('matrix', true), 'id', ['', 'x'])).toEqual(';id;id=x');
    });

    test('serializes an empty array as empty', () => {
      expect(serializePathParameter(param('matrix', false), 'id', [])).toEqual('');
      expect(serializePathParameter(param('matrix', true), 'id', [])).toEqual('');
    });

    test('percent-encodes array items while leaving structural delimiters unescaped', () => {
      expect(serializePathParameter(param('matrix', false), 'id', ['a b', 'c/d'])).toEqual(';id=a%20b,c%2Fd');
      expect(serializePathParameter(param('matrix', true), 'id', ['a b', 'c/d'])).toEqual(';id=a%20b;id=c%2Fd');
    });

    test('serializes objects with explode: false as ;name=comma-separated key-value pairs', () => {
      const value = { role: 'admin', firstName: 'Alex' };
      expect(serializePathParameter(param('matrix', false), 'id', value)).toEqual(';id=role,admin,firstName,Alex');
    });

    test('serializes objects with explode: true as ;key=value pairs', () => {
      const value = { role: 'admin', firstName: 'Alex' };
      expect(serializePathParameter(param('matrix', true), 'id', value)).toEqual(';role=admin;firstName=Alex');
    });

    test('serializes an exploded object with an empty-string value as just the key', () => {
      expect(serializePathParameter(param('matrix', true), 'id', { role: '', firstName: 'Alex' })).toEqual(
        ';role;firstName=Alex',
      );
    });

    test('serializes an empty object as empty', () => {
      expect(serializePathParameter(param('matrix', false), 'id', {})).toEqual('');
      expect(serializePathParameter(param('matrix', true), 'id', {})).toEqual('');
    });

    test('percent-encodes object keys and values while leaving structural delimiters unescaped', () => {
      expect(serializePathParameter(param('matrix', false), 'id', { 'a b': 'c/d' })).toEqual(';id=a%20b,c%2Fd');
      expect(serializePathParameter(param('matrix', true), 'id', { 'a b': 'c/d' })).toEqual(';a%20b=c%2Fd');
    });
  });
});
