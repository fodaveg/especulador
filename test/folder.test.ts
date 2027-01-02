import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SpecsFolder, type FolderChoice, type FolderQuestion } from '../src/specs/folder';
import { makeFake, seedProject } from './helpers';

/** Dos proyectos con specs y uno sin ellas; apunta lo que se le pregunta a la persona. */
async function library(choice: FolderChoice = { kind: 'cancel' }) {
  const fake = makeFake();
  const a = await seedProject(fake, 'A');
  const b = await seedProject(fake, 'B');
  const bare = await fake.api.vault.folderCreate('root', 'Sin specs');
  const questions: FolderQuestion[] = [];
  const folder = new SpecsFolder(fake.api, async (question) => {
    questions.push(question);
    return choice;
  });
  return { fake, a, b, bare, questions, folder };
}

test('las specs van al proyecto de la nota abierta, también desde una subcarpeta', async () => {
  const { fake, a, b, folder, questions } = await library();
  const notes = await fake.api.vault.folderCreate(b.id, 'notas');
  assert.equal(await folder.resolve(b.id), b.specsId);
  assert.equal(await folder.resolve(notes.id), b.specsId);
  assert.equal(await folder.resolve(a.specsId), a.specsId);
  assert.equal(questions.length, 0);
});

test('si no se sabe el proyecto se pregunta, con la ruta de cada carpeta, y no se coge ninguna', async () => {
  const { bare, folder, questions } = await library();
  assert.equal(await folder.resolve(bare.id), null);
  assert.equal(await folder.resolve(null), null);
  assert.deepEqual(questions[0].candidates.map(({ path }) => path), ['A / especificaciones', 'B / especificaciones']);
  assert.equal(questions[0].parent.path, 'Sin specs');
});

test('lo que elige la persona vale para las siguientes', async () => {
  const { bare, a, folder, questions } = await library({ kind: 'create' });
  const created = await folder.resolve(bare.id);
  assert.ok(created !== null && created !== a.specsId);
  assert.equal(await folder.resolve(bare.id), created);
  assert.equal(await folder.find(bare.id), created);
  assert.equal(questions.length, 1);
});
