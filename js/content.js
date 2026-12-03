
import { round, score } from './score.js';

/**
 * Path to directory containing `_list.json` and all levels
 */
const dir = 'data';

async function safeFetchJson(url) {
    const res = await fetch(url);
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return await res.json();
}

export async function fetchList() {
    try {
        const list = await safeFetchJson(`${dir}/_list.json`);
        if (!Array.isArray(list)) {
            throw new Error('_list.json is not an array');
        }

        return await Promise.all(
            list.map(async (path, rank) => {
                try {
                    const level = await safeFetchJson(`${dir}/${path}.json`);
                    const records = Array.isArray(level.records)
                        ? [...level.records].sort((a, b) => b.percent - a.percent)
                        : [];

                    return [
                        {
                            ...level,
                            path,
                            records,
                        },
                        null,
                    ];
                } catch (err) {
                    console.error(`Failed to load level #${rank + 1} ${path}.`, err);
                    return [null, path];
                }
            }),
        );
    } catch (err) {
        console.error('Failed to load list.', err);
        return null;
    }
}

export async function fetchEditors() {
    try {
        const editors = await safeFetchJson(`${dir}/_editors.json`);
        return Array.isArray(editors) ? editors : [];
    } catch {
        return [];
    }
}

export async function fetchLeaderboard() {
    const list = await fetchList();
    if (!Array.isArray(list)) {
        return [[], ['_list.json']];
    }

    const scoreMap = {};
    const errs = [];

    list.forEach(([level, err], rank) => {
        if (err || !level) {
            if (err) errs.push(err);
            return;
        }

        const verifier =
            Object.keys(scoreMap).find(
                (u) => u.toLowerCase() === String(level.verifier || '').toLowerCase(),
            ) || (level.verifier || 'Unknown');

        scoreMap[verifier] ??= {
            verified: [],
            completed: [],
            progressed: [],
        };

        scoreMap[verifier].verified.push({
            rank: rank + 1,
            level: level.name,
            score: score(rank + 1, 100, level.percentToQualify),
            link: level.verification,
        });

        (level.records || []).forEach((record) => {
            const user =
                Object.keys(scoreMap).find(
                    (u) => u.toLowerCase() === String(record.user || '').toLowerCase(),
                ) || record.user;

            scoreMap[user] ??= {
                verified: [],
                completed: [],
                progressed: [],
            };

            const { completed, progressed } = scoreMap[user];
            if (record.percent === 100) {
                completed.push({
                    rank: rank + 1,
                    level: level.name,
                    score: score(rank + 1, 100, level.percentToQualify),
                    link: record.link,
                });
                return;
            }

            progressed.push({
                rank: rank + 1,
                level: level.name,
                percent: record.percent,
                score: score(rank + 1, record.percent, level.percentToQualify),
                link: record.link,
            });
        });
    });

    const res = Object.entries(scoreMap).map(([user, scores]) => {
        const { verified, completed, progressed } = scores;
        const total = [verified, completed, progressed]
            .flat()
            .reduce((prev, cur) => prev + cur.score, 0);

        return {
            user,
            total: round(total),
            ...scores,
        };
    });

    return [res.sort((a, b) => b.total - a.total), errs];
}
