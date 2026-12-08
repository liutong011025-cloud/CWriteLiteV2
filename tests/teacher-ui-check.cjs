const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const user = { id: 'teacher', username: 'Local teacher', role: 'teacher' };
    const published = { status: 'published', sections: [], updatedAt: new Date().toISOString() };
    await page.route('**/api/**', route => route.fulfill({ json: {} }));
    await page.route('**/api/auth', route => route.fulfill({ json: { user } }));
    await page.route('**/api/data', route => route.fulfill({ json: { user, characters: [], stories: [], profile: {}, mapState: {}, vocabulary: [] } }));
    let mapDraft;
    await page.route('**/api/teacher-maps', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { maps: mapDraft ? [mapDraft] : [] } });
      const body = route.request().postDataJSON();
      if (body.action === 'save') mapDraft = { ...body.map, updatedAt: 'saved' };
      if (body.action === 'generate') {
        assert.equal(body.updatedAt, mapDraft.updatedAt);
        assert.equal(mapDraft.topicsPerUnlock, 2);
        assert.equal(mapDraft.topics[0].name, 'Space & Alien Planets');
        mapDraft = {
          ...mapDraft,
          imageUrl: '/adventure/world.webp',
          imageVisualSpec: JSON.stringify({version:3, topics:mapDraft.topics.map(topic => topic.name)}),
          topics: mapDraft.topics.map((topic, index) => index === 0 ? {...topic,x:67,y:28} : topic),
        };
      }
      return route.fulfill({ json: { map: mapDraft } });
    });
    let sentFeedback;
    await page.route('**/api/teacher-dashboard', route => {
      if (route.request().method()==='POST') {
        const data=route.request().postDataJSON();
        if(data.action==='track')return route.fulfill({json:{recommendation:'Show where the key came from.',changes:[
          {sentenceId:'story:0:0',original:'A bird found a key.',suggestion:'A bird spotted a key.',reason:'A more precise verb.',context:''},
          {sentenceId:'story:0:1',original:'It flew home.',suggestion:'It flew toward its nest.',reason:'More specific wording.',context:''},
        ]}});
        if(data.action==='feedback'){sentFeedback=data;return route.fulfill({json:{success:true}});}
        return route.fulfill({json:{message:'A suggestion.'}});
      }
      return route.fulfill({
      json: {
        students: [{
          id: 's1', username: 'Sample student', unlocked: 1, progress: { count: 1, totals: [4, 3, 3, 2, 4] },
          stories: [
            { ...published, id: 'w1', title: 'Sample story', content: 'A bird found a key. It flew home.', canvas: { writingType: 'story' } },
            {
              ...published, id: 'w2', title: 'Coral drama', content: '',
              characterSnapshots: [{ id: 'c1', name: 'Nia', imageUrl: '/adventure/cagent.webp' }],
              canvas: {
                writingType: 'drama',
                drama: { scenes: [{
                  id: 'scene1', name: 'Under the waves', settingDescription: 'A bright coral reef',
                  backgroundImageUrl: '/adventure/scene-ocean.webp', sceneDescription: 'Nia discovers a shell.',
                  actors: [{ characterId: 'c1', x: 45, y: 80, scale: 1, flipped: false }],
                  lines: [{ id: 'l1', kind: 'thought', characterId: 'c1', text: 'Where did it come from?' }],
                }] },
              },
            },
          ],
        }, {
          id: 's2', username: 'Student without writing', unlocked: 0, progress: { count: 0, totals: [0, 0, 0, 0, 0] }, stories: [],
        }],
      },
      });
    });
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {
          this.onstart();
          this.onresult({ resultIndex: 0, results: [{ 0: { transcript: 'Think about the setting' }, isFinal: false }] });
        }
        stop() {
          this.onresult({ resultIndex: 0, results: [{ 0: { transcript: 'Think about the setting.' }, isFinal: true }] });
          this.onend();
        }
        abort() { window.voiceAborted = true; }
      };
    });
    await page.goto('http://127.0.0.1:3190/');
    await page.getByRole('heading', { name: 'Classroom overview' }).waitFor();
    const noWorks = page.getByRole('region', { name: 'Students with no works yet' });
    await noWorks.getByRole('button', { name: /Student without writing.*No works yet/ }).waitFor();
    assert.equal(await noWorks.getByRole('button', { name: /Sample student/ }).count(), 0);
    await page.getByRole('button', { name: 'Students', exact: true }).click();
    await page.getByRole('button', { name: /Sample student/ }).click();
    await page.getByRole('button', { name: /Sample story/ }).click();
    await page.locator('.teacher-review-prose').getByText('A bird found a key. It flew home.').waitFor();
    assert.equal(await page.locator('.teacher-track-row').count(),0);
    await page.getByRole('button', { name: 'Help me review' }).click();
    await page.getByText('Optional recommendation').waitFor();
    await page.locator('.teacher-track-proposal').first().waitFor();
    await page.screenshot({path:'outputs/teacher-track-changes-preview.png',fullPage:true});
    await page.getByRole('button', { name: 'Add to feedback' }).click();
    await page.getByRole('button', { name: 'Accept',exact:true }).first().click();
    await page.getByRole('button', { name: 'Dismiss',exact:true }).click();
    await page.getByRole('button', { name: 'Overview',exact:true }).click();
    assert.equal(await page.locator('.teacher-track-row').count(),0);
    await page.getByRole('button', { name: 'Submit feedback' }).click();
    await page.getByText('Feedback sent to the student’s Writing Board.').waitFor();
    assert.equal(sentFeedback.changes.length,1);
    assert.equal(sentFeedback.changes[0].suggestion,'A bird spotted a key.');
    assert.equal(sentFeedback.content,'Show where the key came from.');
    await page.getByRole('button', { name: 'LuminAI Library' }).click();
    await page.getByRole('button', { name: /Sample story/ }).waitFor();
    await page.getByRole('button', { name: 'Drama', exact: true }).click();
    await page.getByRole('button', { name: /Coral drama/ }).click();
    await page.getByRole('heading', { name: 'Scene 1 — Under the waves' }).waitFor();
    await page.getByText('A bright coral reef').waitFor();
    await page.getByAltText('Nia', { exact: true }).waitFor();
    assert.equal(await page.locator('.drama-complete-background').getAttribute('src'), '/adventure/scene-ocean.webp');
    await page.getByText('Where did it come from?',{exact:false}).waitFor();
    await page.getByRole('button', { name: 'Track Changes' }).click();
    await page.getByText('Under the waves · Nia thinks').waitFor();
    await page.getByRole('button', { name: 'Voice input' }).click();
    await page.getByText('Listening…', { exact: false }).waitFor();
    await page.getByText('Think about the setting', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Stop recording' }).click();
    await page.getByText('Voice input stopped.', { exact: false }).waitFor();
    assert.equal(await page.getByLabel('Feedback', { exact: true }).inputValue(), 'Think about the setting.');
    await page.getByRole('button', { name: 'Voice input' }).click();
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    assert.equal(await page.evaluate(() => window.voiceAborted), true);
    await page.getByRole('button', { name: 'Writing Map', exact: true }).click();
    const drafts = page.locator('.teacher-drafts');
    await drafts.getByRole('button', { name: /Original Writing Adventure/ }).waitFor();
    assert.equal(await page.getByAltText('Writing map preview').getAttribute('src'), '/adventure/world.webp');
    assert.equal(await page.locator('.teacher-original-topics li').count(), 7);
    const draftsBox = await drafts.boundingBox();
    const mapBox = await page.locator('.teacher-map-result').boundingBox();
    const topicsBox = await page.locator('.teacher-topic-settings').boundingBox();
    assert.ok(draftsBox.x < mapBox.x && mapBox.x < topicsBox.x);
    assert.ok(mapBox.width > Math.max(draftsBox.width, topicsBox.width));
    await drafts.getByRole('button', { name: /New map/ }).click();
    const placeholder = page.locator('.teacher-map-placeholder');
    await placeholder.getByText('Your adventure map will appear here').waitFor();
    assert.equal(await placeholder.locator('span').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Place on map' }).count(), 0);
    const generate = page.getByRole('button', { name: /Generate map image/ });
    assert.equal(await generate.isDisabled(), true);
    await page.getByRole('button', { name: 'Save topics' }).click();
    await page.getByText('Topics saved.').waitFor();
    assert.equal(await generate.isDisabled(), true);
    const topicList = page.locator('.teacher-topic-order');
    assert.equal(await topicList.locator('li').count(), 3);
    await page.getByRole('button', { name: /Add topic/ }).click();
    assert.equal(await topicList.locator('li').count(), 4);
    await topicList.locator('li').last().getByRole('button', { name: 'Remove topic' }).click();
    assert.equal(await topicList.locator('li').count(), 3);
    await topicList.scrollIntoViewIfNeeded();
    await topicList.evaluate(list => {list.scrollTop = 0});
    const dragHandle = await page.getByRole('button', { name: 'Drag topic 2', exact: true }).boundingBox();
    const dropRow = await topicList.locator('.teacher-topic-row').first().boundingBox();
    await page.mouse.move(dragHandle.x + dragHandle.width / 2, dragHandle.y + dragHandle.height / 2);
    await page.mouse.down();
    await page.mouse.move(dropRow.x + 42, dropRow.y + 14, {steps: 8});
    await page.mouse.move(dropRow.x + 47, dropRow.y + 14);
    await page.mouse.up();
    assert.equal(await topicList.getByLabel('Topic name').first().inputValue(), 'Space & Alien Planets');
    await page.getByLabel('Topics per unlock').selectOption('2');
    assert.equal(await topicList.getByText('Unlock group 1', { exact: true }).count(), 2);
    for (const grammar of await topicList.getByLabel('Grammar focus').all()) await grammar.fill('Past tense');
    await page.getByRole('button', { name: 'Save topics' }).click();
    await page.getByText('Topics saved.').waitFor();
    await generate.click();
    await page.getByAltText('Writing map preview').waitFor();
    const pin = page.locator('.teacher-map-pin').first();
    assert.equal(await pin.textContent(), '1. Space & Alien Planets');
    assert.equal(await pin.evaluate(element => element.style.left), '67%');
    assert.equal(await page.getByRole('button', { name: 'Place on map' }).count(), 0);
    await page.setViewportSize({ width: 600, height: 900 });
    const narrowMap = await page.locator('.teacher-map-result').boundingBox();
    const narrowTopics = await page.locator('.teacher-topic-settings').boundingBox();
    assert.ok(narrowMap.y < narrowTopics.y);
    assert.deepEqual(errors, []);
    console.log('PASS teacher review, dictation, and topic placement after map generation');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
