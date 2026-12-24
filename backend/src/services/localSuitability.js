const ACTIVITY_CATEGORIES = Object.freeze([
    { value: 'COMMERCE_DETAIL', label: 'Commerce de détail' },
    { value: 'ALIMENTATION_RESTAURATION', label: 'Alimentation et restauration' },
    { value: 'SERVICES_BUREAU', label: 'Services et activités de bureau' },
    { value: 'ARTISANAT', label: 'Artisanat et petite production' },
    { value: 'STOCKAGE_GROS', label: 'Stockage et commerce de gros' }
]);

const COMPATIBLE_ACTIVITIES_BY_LOCAL_TYPE = Object.freeze({
    COMMERCE: Object.freeze([
        'COMMERCE_DETAIL',
        'ALIMENTATION_RESTAURATION',
        'SERVICES_BUREAU',
        'ARTISANAT'
    ]),
    BUREAU: Object.freeze(['SERVICES_BUREAU']),
    MAGASIN: Object.freeze([
        'COMMERCE_DETAIL',
        'ALIMENTATION_RESTAURATION',
        'ARTISANAT',
        'STOCKAGE_GROS'
    ]),
    MARCHE: Object.freeze([
        'COMMERCE_DETAIL',
        'ALIMENTATION_RESTAURATION',
        'ARTISANAT'
    ])
});

const ACTIVITY_CATEGORY_VALUES = new Set(ACTIVITY_CATEGORIES.map(({ value }) => value));

function parseConfiguredActivityCategories(value) {
    if (value === null || value === undefined || value === '') return null;
    const categories = Array.isArray(value) ? value : JSON.parse(value);
    if (!Array.isArray(categories) || categories.some((category) => !ACTIVITY_CATEGORY_VALUES.has(category))) {
        throw new Error('La liste des activités autorisées du local est invalide.');
    }
    return [...new Set(categories)];
}

function validateConfiguredActivityCategories(value, localType) {
    if (!Array.isArray(value) || value.some((category) => !ACTIVITY_CATEGORY_VALUES.has(category))) {
        return 'Sélectionnez une liste valide d’activités autorisées pour ce local.';
    }
    const compatibleByType = getCompatibleActivityCategories(localType);
    if (value.some((category) => !compatibleByType.includes(category))) {
        return 'Une ou plusieurs activités ne correspondent pas au type de ce local.';
    }
    return null;
}

function getCompatibleActivityCategories(localType, configuredCategories = null) {
    const configured = parseConfiguredActivityCategories(configuredCategories);
    const compatibleByType =
        COMPATIBLE_ACTIVITIES_BY_LOCAL_TYPE[String(localType || '').trim().toUpperCase()] || [];
    if (configured !== null) {
        return configured.filter((category) => compatibleByType.includes(category));
    }
    return compatibleByType;
}

function isActivityCompatible(localType, activityCategory, configuredCategories = null) {
    return getCompatibleActivityCategories(localType, configuredCategories).includes(activityCategory);
}

function isActivityExplicitlyAuthorized(localType, activityCategory, configuredCategories) {
    const configured = parseConfiguredActivityCategories(configuredCategories);
    return configured !== null &&
        getCompatibleActivityCategories(localType, configured).includes(activityCategory);
}

function getActivityCategoryLabel(value) {
    return ACTIVITY_CATEGORIES.find((category) => category.value === value)?.label || null;
}

module.exports = {
    ACTIVITY_CATEGORIES,
    getActivityCategoryLabel,
    getCompatibleActivityCategories,
    isActivityCompatible,
    isActivityExplicitlyAuthorized,
    parseConfiguredActivityCategories,
    validateConfiguredActivityCategories
};
