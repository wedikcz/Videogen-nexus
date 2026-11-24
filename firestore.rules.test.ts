import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf-8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf-8'));

test('firestore.rules includes default-deny net, verified user gate, and all blueprint collections', () => {
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /match \/users\/\{userId\}/);
  assert.match(rules, /match \/projects\/\{projectId\}/);
  assert.match(rules, /allow list: if false;/);
  assert.match(rules, /allow list: if isOwner\(userId\) && resource\.data\.ownerId == request\.auth\.uid;/);
  assert.ok(blueprint.firestore['/users/{userId}']);
  assert.ok(blueprint.firestore['/users/{userId}/projects/{projectId}']);
});

test('blueprint volumetric limits match rules bounds for Dirty Dozen defense', () => {
  const userProps = blueprint.entities.UserProfile.properties;
  const projProps = blueprint.entities.SavedProject.properties;

  assert.equal(userProps.displayName.maxLength, 80);
  assert.equal(userProps.preferredChannelName.maxLength, 100);
  assert.equal(projProps.title.maxLength, 200);
  assert.equal(projProps.topicPrompt.maxLength, 4000);
  assert.match(rules, /data\.displayName\.size\(\) <= 80/);
  assert.match(rules, /data\.topicPrompt\.size\(\) <= 4000/);
  assert.match(rules, /data\.yppScore >= 0\s*&&\s*data\.yppScore <= 100/);
});
