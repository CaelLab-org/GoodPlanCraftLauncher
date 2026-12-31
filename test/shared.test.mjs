import test from 'node:test';
import assert from 'node:assert/strict';

import {
  compareVersions,
  curseForgeCdnUrl,
  foldText,
  mergeVersionProfile,
  parseIni,
  parseVersionPart,
  sanitizeInstanceName,
  stringifyIni,
  versionMcVersion,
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

test('mergeVersionProfile 把加载器合并成自带原版的自包含版本', () => {
  const base = {
    id: '26.4',
    type: 'release',
    releaseTime: '2026-12-01T00:00:00Z',
    time: '2026-12-01T00:00:00Z',
    mainClass: 'net.minecraft.client.main.Main',
    libraries: [{ name: 'base:a:1' }, { name: 'shared:b:1' }],
    arguments: { game: ['--version', '26.4'], jvm: ['-Xss1M'] },
  };
  const profile = {
    id: 'fabric-loader-0.20.1-26.4',
    inheritsFrom: '26.4',
    releaseTime: '2027-01-01T00:00:00Z',
    time: '2027-01-01T00:00:00Z',
    type: 'release',
    mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
    arguments: { game: [], jvm: ['-DFabricMcEmu= net.minecraft.client.main.Main '] },
    libraries: [{ name: 'fabric:loader:0.20.1' }, { name: 'shared:b:1', marker: 'loader' }],
  };

  const merged = mergeVersionProfile(base, profile, 'fabric-loader-0.20.1-26.4', '26.4');

  assert.equal(merged.id, 'fabric-loader-0.20.1-26.4');
  assert.equal(merged.inheritsFrom, undefined);
  assert.equal(merged.mainClass, 'net.fabricmc.loader.impl.launch.knot.KnotClient');
  assert.equal(merged.releaseTime, base.releaseTime);
  assert.equal(merged.gpclMcVersion, '26.4');
  assert.equal(versionMcVersion(merged), '26.4');
  assert.deepEqual(merged.libraries.map((lib) => lib.name), ['base:a:1', 'shared:b:1', 'fabric:loader:0.20.1']);
  assert.equal(merged.libraries.find((lib) => lib.name === 'shared:b:1').marker, 'loader');
  assert.deepEqual(merged.arguments.game, ['--version', '26.4']);
  assert.deepEqual(merged.arguments.jvm, ['-Xss1M', '-DFabricMcEmu= net.minecraft.client.main.Main ']);
});
