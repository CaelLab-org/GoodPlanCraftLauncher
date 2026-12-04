import test from 'node:test';
import assert from 'node:assert/strict';

import {
  compareVersions,
  curseForgeCdnUrl,
  foldText,
  parseIni,
  parseVersionPart,
  sanitizeInstanceName,
  stringifyIni,
} from '../dist/shared.js';

test('parseVersionPart 只取前导数字', () => {
  assert.equal(parseVersionPart('2-alpha-linux'), 2);
  assert.equal(parseVersionPart('10'), 10);
  assert.equal(parseVersionPart('alpha'), 0);
  assert.equal(parseVersionPart(''), 0);
});

test('compareVersions 按数字段比较', () => {
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareVersions('1.9.9', '1.10.0'), -1);
  assert.equal(compareVersions('1.10.0', '1.10.0'), 0);
  assert.equal(compareVersions('1.10.0-alpha', '1.10.0'), 0);
  assert.equal(compareVersions('2.0', '1.99.99'), 1);
});

test('sanitizeInstanceName 清洗非法字符并避让重名', () => {
  const exists = (name) => name === '我的世界';
  assert.equal(sanitizeInstanceName('我的<世界>', 'fallback', exists, 'instance'), '我的_世界_');
  assert.equal(sanitizeInstanceName('我的世界', 'fallback', exists, 'instance'), '我的世界 (2)');
  assert.equal(sanitizeInstanceName('   ', 'fallback', () => false, 'instance'), 'fallback');
  assert.equal(sanitizeInstanceName('CON', 'fallback', () => false, 'pack'), 'CON_pack');
});

test('curseForgeCdnUrl 生成正确路径', () => {
  assert.equal(
    curseForgeCdnUrl(123456, 'a b.jar'),
    'https://edge.forgecdn.net/files/1234/56/a%20b.jar'
  );
  assert.equal(
    curseForgeCdnUrl('987654', 'pack.zip', 'mediafilez'),
    'https://mediafilez.forgecdn.net/files/9876/54/pack.zip'
  );
  assert.equal(curseForgeCdnUrl('123', 'x.jar'), '');
  assert.equal(curseForgeCdnUrl(123456, ''), '');
});

test('INI 解析与序列化可往返', () => {
  const source = ['[general]', 'language=zh-CN', 'welcomeSeen=true', '', '[download]', 'maxConcurrent=64'].join('\n');
  const parsed = parseIni(source);
  assert.equal(parsed.general.language, 'zh-CN');
  assert.equal(parsed.general.welcomeSeen, true);
  assert.equal(parsed.download.maxConcurrent, 64);

  const roundTrip = parseIni(stringifyIni(parsed));
  assert.deepEqual(roundTrip, parsed);
});

test('foldText 去掉大小写和变音符号', () => {
  assert.equal(foldText('École'), 'ecole');
  assert.equal(foldText('中文'), '中文');
});
