export async function beginMixamoDownload(page, { character, clip, pack }) {
  if (Boolean(clip) === Boolean(pack)) throw new Error('Choisis un clip ou un pack Mixamo.');

  const origin = 'https://www.mixamo.com';
  const timeout = pack ? 30_000 : 15_000;
  const normalize = value => value.replace(/\s+/g, ' ').trim();
  const expectedCharacter = normalize(character);
  const expectedName = normalize((pack ?? clip).name);
  const expectedDescription = normalize(clip?.description ?? '');
  const itemName = pack ? 'pack' : 'clip';
  const playerTitle = page.locator('.product-nav h2:visible');
  const dialog = page.locator('.asset-download-modal:visible');

  function assertOrigin() {
    if (new URL(page.url()).origin !== origin) {
      throw new Error('Partage l’onglet www.mixamo.com de ton profil Chrome personnel.');
    }
  }

  async function assertCharacter(selectedName) {
    assertOrigin();
    const navigation = page.getByRole('navigation');
    if (await navigation.getByText(/^(log in|sign in|sign up)$/i).first().isVisible()) {
      throw new Error('La session Mixamo personnelle a expiré. Reconnecte-toi dans Chrome.');
    }
    const strong = playerTitle.locator('strong');
    const characterTitle = await strong.count() === 1 ? strong : playerTitle;
    const names = (await characterTitle.allTextContents()).map(normalize);
    if (names.length !== 1 || names[0] !== expectedCharacter) {
      throw new Error(`Le lecteur Mixamo doit afficher « ${expectedCharacter} ».`);
    }
    if (selectedName) {
      const expectedTitle = `${selectedName} on ${expectedCharacter}`;
      const animatedTitle = playerTitle.and(page.getByRole('heading', {
        level: 2, name: expectedTitle, exact: true, includeHidden: true,
      }));
      if (await animatedTitle.count() !== 1) {
        throw new Error(`Le lecteur Mixamo doit afficher « ${expectedTitle} ».`);
      }
    }
  }

  await assertCharacter();
  const previousDialog = dialog.getByRole('button', { name: 'Cancel', exact: true });
  if (await previousDialog.isVisible()) await previousDialog.click({ timeout });
  const searchType = pack ? 'MotionPack' : 'Motion%2CMotionPack';
  const search = `${origin}/#/?page=1&query=${encodeURIComponent(expectedName)}&type=${searchType}`;
  await page.goto(search, { waitUntil: 'domcontentloaded', timeout });
  await assertCharacter();

  const card = pack ? '.product-animation-pack:visible' : '.product-animation:visible';
  let matches = page.locator(card).filter({
    has: page.getByText(expectedName, { exact: true }),
  });
  if (expectedDescription) {
    matches = matches.filter({
      has: page.getByText(`Description: ${expectedDescription}`, { exact: true }),
    });
  }
  try {
    await matches.first().waitFor({ state: 'visible', timeout });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    throw new Error(`Le ${itemName} Mixamo « ${expectedName} » est introuvable${expectedDescription ? ` (${expectedDescription})` : ''}.`);
  }
  if (await matches.count() !== 1) {
    const help = pack ? '' : ' Précise la description du mouvement.';
    throw new Error(`Plusieurs ${itemName}s Mixamo correspondent à « ${expectedName} ».${help}`);
  }
  await assertCharacter();
  let description = '';
  let count;
  if (pack) {
    const counter = matches.getByText(/^\d+\s+animations?$/i);
    if (await counter.count() === 1) {
      count = Number.parseInt(normalize(await counter.textContent({ timeout })), 10);
    }
    if (pack.count !== undefined && count !== pack.count) {
      throw new Error(`Le pack Mixamo « ${expectedName} » doit afficher ${pack.count} animations.`);
    }
  } else {
    const descriptionElement = matches.getByText(/^Description:/);
    if (await descriptionElement.count() === 1) {
      description = normalize((await descriptionElement.textContent({ timeout })).replace(/^Description:\s*/, ''));
    }
  }
  const selected = matches.and(page.locator('.product-selected'));
  await matches.click({ timeout });

  const loading = page.getByText(/^Loading[.…]+$/i).first();
  await loading.waitFor({ state: 'hidden', timeout });
  await selected.waitFor({ state: 'visible', timeout });
  await assertCharacter(expectedName);

  const inPlace = page.locator('input[name="inplace"]');
  if (clip?.inPlace) await inPlace.waitFor({ state: 'attached', timeout });
  if (clip && await inPlace.count() === 1 && await inPlace.isChecked() !== clip.inPlace) {
    await inPlace.setChecked(clip.inPlace, { timeout });
    await loading.waitFor({ state: 'hidden', timeout });
  }
  async function assertInPlace() {
    if (!clip) return;
    const count = await inPlace.count();
    if (count > 1 || (count === 1 ? await inPlace.isChecked() : false) !== clip.inPlace) {
      throw new Error(`Le clip « ${expectedName} » ne permet pas de confirmer le réglage In Place demandé.`);
    }
  }
  await assertInPlace();

  await page.getByRole('button', { name: 'Download', exact: true }).click({ timeout });
  await dialog.getByText(/^Download Settings$/i).waitFor({ state: 'visible', timeout });
  const fields = dialog.locator('select');
  const expected = [
    /^FBX Binary(?:\s*\(\.fbx\))?$/i,
    pack ? /^No Character$/i : /^Without Skin$/i,
    /^30(?:\s*fps)?$/i,
    /^None$/i,
  ];
  const options = await fields.evaluateAll(selects => selects.map(select =>
    Array.from(select.options, option => ({ label: option.label.trim(), value: option.value }))));
  if (options.length !== expected.length) {
    throw new Error('Le dialogue Mixamo doit proposer quatre réglages d’export.');
  }
  for (const [index, label] of expected.entries()) {
    const option = options[index].find(item => label.test(item.label));
    if (!option) throw new Error(`Réglage Mixamo introuvable pour « ${expectedName} » (${label}).`);
    const field = fields.nth(index);
    if (await field.inputValue() !== option.value) await field.selectOption(option.value, { timeout });
  }
  const settings = await fields.evaluateAll(selects => selects.map(select => select.selectedOptions[0]?.label.trim()));
  if (settings.length !== expected.length || expected.some((label, index) => !label.test(settings[index] ?? ''))) {
    const skin = pack ? 'No Character' : 'Without Skin';
    throw new Error(`Mixamo n’a pas appliqué les réglages FBX Binary, ${skin}, 30 i/s et None.`);
  }

  await assertCharacter(expectedName);
  if (await selected.count() !== 1) throw new Error(`Le ${itemName} Mixamo « ${expectedName} » n’est plus sélectionné.`);
  await assertInPlace();
  await dialog.getByRole('button', { name: 'Download', exact: true }).click({ timeout });
  if (pack) return { character: expectedCharacter, name: expectedName, count };
  return { character: expectedCharacter, name: expectedName, description, inPlace: clip.inPlace };
}

export { beginMixamoDownload as beginMixamoPackDownload };
