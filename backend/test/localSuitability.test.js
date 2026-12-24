const test = require('node:test');
const assert = require('node:assert/strict');
const {
    ACTIVITY_CATEGORIES,
    getActivityCategoryLabel,
    getCompatibleActivityCategories,
    isActivityExplicitlyAuthorized,
    isActivityCompatible,
    parseConfiguredActivityCategories,
    validateConfiguredActivityCategories
} = require('../src/services/localSuitability');

test('activity compatibility follows the declared type of the local', () => {
    assert.equal(isActivityCompatible('BUREAU', 'SERVICES_BUREAU'), true);
    assert.equal(isActivityCompatible('BUREAU', 'ALIMENTATION_RESTAURATION'), false);
    assert.equal(isActivityCompatible('COMMERCE', 'ALIMENTATION_RESTAURATION'), true);
    assert.equal(isActivityCompatible('unknown', 'COMMERCE_DETAIL'), false);
});

test('available activity categories have labels and unsupported categories are rejected', () => {
    assert.equal(ACTIVITY_CATEGORIES.length > 0, true);
    assert.equal(getActivityCategoryLabel('COMMERCE_DETAIL'), 'Commerce de détail');
    assert.equal(getActivityCategoryLabel('NOT_A_CATEGORY'), null);
    assert.deepEqual(getCompatibleActivityCategories('BUREAU'), ['SERVICES_BUREAU']);
});

test('local-specific allowed activities can narrow, but cannot bypass, the local type', () => {
    assert.deepEqual(
        getCompatibleActivityCategories('COMMERCE', ['COMMERCE_DETAIL']),
        ['COMMERCE_DETAIL']
    );
    assert.equal(isActivityCompatible('COMMERCE', 'ALIMENTATION_RESTAURATION', ['COMMERCE_DETAIL']), false);
    assert.equal(isActivityCompatible('BUREAU', 'ALIMENTATION_RESTAURATION', ['ALIMENTATION_RESTAURATION']), false);
    assert.equal(isActivityExplicitlyAuthorized('COMMERCE', 'COMMERCE_DETAIL', null), false);
    assert.equal(isActivityExplicitlyAuthorized('COMMERCE', 'COMMERCE_DETAIL', ['COMMERCE_DETAIL']), true);
    assert.equal(isActivityExplicitlyAuthorized('BUREAU', 'ALIMENTATION_RESTAURATION', ['ALIMENTATION_RESTAURATION']), false);
    assert.equal(validateConfiguredActivityCategories(['SERVICES_BUREAU'], 'BUREAU'), null);
    assert.match(
        validateConfiguredActivityCategories(['ALIMENTATION_RESTAURATION'], 'BUREAU'),
        /ne correspondent pas au type/
    );
    assert.deepEqual(parseConfiguredActivityCategories('["COMMERCE_DETAIL"]'), ['COMMERCE_DETAIL']);
    assert.deepEqual(parseConfiguredActivityCategories('[]'), []);
});
