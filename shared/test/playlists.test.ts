import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playlistSongs, liveSongIds, sortPlaylists, cleanPlaylistName } from '../src/index.ts'

const songs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
const t = (ms: number) => ({ toMillis: () => ms })

test('playlistSongs keeps the order and skips missing songs', () => {
  assert.deepEqual(playlistSongs(['c', 'x', 'a'], songs).map((s) => s.id), ['c', 'a'])
  assert.deepEqual(playlistSongs([], songs), [])
})

test('liveSongIds drops missing ids and repeats', () => {
  assert.deepEqual(liveSongIds(['b', 'x', 'a', 'b'], songs), ['b', 'a'])
})

test('sortPlaylists: most recently updated first, then by name', () => {
  const lists = [
    { name: 'warm-up', updatedAt: t(1) },
    { name: 'Jam', updatedAt: t(5) },
    { name: 'blues', updatedAt: t(5) },
    { name: 'new', updatedAt: null },
  ]
  assert.deepEqual(sortPlaylists(lists).map((p) => p.name), ['blues', 'Jam', 'warm-up', 'new'])
})

test('cleanPlaylistName trims and collapses spaces', () => {
  assert.equal(cleanPlaylistName('  Friday  jam '), 'Friday jam')
  assert.equal(cleanPlaylistName('   '), '')
})
