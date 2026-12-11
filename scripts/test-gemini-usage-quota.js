const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../js/usageQuota/adapters/gemini.js'), 'utf8');

async function readQuota(viewer) {
    const response = [
        { path: [], data: { viewer } },
        { path: ['viewer', 'if_can_see_g1_interventions', 'rpcs'], data: { getG1Interventions: {} } }
    ];
    const adapter = vm.runInNewContext(source + '\nGeminiUsageQuota', {
        URL,
        location: new URL('https://gemini.google.com/app/test'),
        fetch: async url => {
            const variables = JSON.parse(url.searchParams.get('variables'));
            assert.equal(variables.includeUsageLimits, true);
            return new Response(")]}'\n" + JSON.stringify(response));
        }
    });
    return structuredClone(await adapter.readDirectUsage());
}

test('Gemini reads both quota periods from the usage limits branch, including zero usage', async () => {
    const reset = '2026-12-12T05:00:00Z';
    const result = await readQuota({
        status: { featureGates: { canSeeUsageLimits: true } },
        if_can_see_usage_limits: {
            if_extra_usage_enabled: {
                rpcs: { getUsageInfo: { pools: [{ poolType: 'GXU_WEEKLY', remainingCredits: 100 }] } }
            },
            rpcs: { getUsageInfo: { pools: [
                { poolType: 'GXU_WEEKLY', percentageUsed: 0.37, gxu: { windowRefreshesAt: reset } },
                { poolType: 'GXU_FIVE_HOURLY', percentageUsed: 0, gxu: { windowRefreshesAt: reset } }
            ] } }
        }
    });
    assert.deepEqual(result.metrics.map(({ labelKey, value, resetAt }) => [labelKey, value, resetAt]), [
        ['FiveHour', 0, Date.parse(reset)], ['Weekly', 37, Date.parse(reset)]
    ]);
});

test('a viewer without access to usage limits has no quota metrics', async () => {
    const result = await readQuota({ status: { featureGates: { canSeeUsageLimits: false } } });
    assert.deepEqual(result, { metrics: [] });
});

test('Gemini still reads older responses with usage pools directly under viewer.rpcs', async () => {
    const result = await readQuota({
        rpcs: { getUsageInfo: { pools: [{ poolType: 'GXU_WEEKLY', percentageUsed: 0.25 }] } }
    });
    assert.deepEqual(result.metrics.map(({ labelKey, value }) => [labelKey, value]), [['Weekly', 25]]);
});
