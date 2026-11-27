import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const pbxprojPath = path.join(
    projectRoot,
    'node_modules',
    'appium-xcuitest-driver',
    'node_modules',
    'appium-webdriveragent',
    'WebDriverAgent.xcodeproj',
    'project.pbxproj'
);

if (!fs.existsSync(pbxprojPath)) {
    console.log('[wda:patch] WebDriverAgent.xcodeproj not found yet — skipping patch.');
    process.exit(0);
}

// Optionally read WDA_BUNDLE_ID and XCODE_ORG_ID from .env if present
const envPath = path.join(projectRoot, '.env');
const envVars = new Map();
if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
            envVars.set(trimmed.slice(0, eqIdx).trim(), trimmed.slice(eqIdx + 1).trim());
        }
    }
}

const wdaRunnerId = process.env.WDA_BUNDLE_ID || envVars.get('WDA_BUNDLE_ID') || '';
const prefix = wdaRunnerId ? wdaRunnerId.replace(/\.WebDriverAgentRunner$/, '') : '';

let content = fs.readFileSync(pbxprojPath, 'utf8');
let changed = false;

const replacements = [['IPHONEOS_DEPLOYMENT_TARGET = 13.0;', 'IPHONEOS_DEPLOYMENT_TARGET = 16.0;']];
if (wdaRunnerId && prefix) {
    replacements.push(
        ['com.facebook.WebDriverAgentRunner', wdaRunnerId],
        ['com.facebook.WebDriverAgentLib', `${prefix}.WebDriverAgentLib`],
        ['com.facebook.IntegrationApp', `${prefix}.IntegrationApp`]
    );
} else {
    console.log('[wda:patch] WDA_BUNDLE_ID not set — patched iOS deployment target only.');
}

for (const [from, to] of replacements) {
    if (content.includes(from)) {
        content = content.replaceAll(from, to);
        changed = true;
    }
}

if (changed) {
    fs.writeFileSync(pbxprojPath, content, 'utf8');
    console.log(`[wda:patch] Patched WebDriverAgent.xcodeproj (iOS >= 16.0, prefix: ${prefix}).`);
} else {
    console.log('[wda:patch] WebDriverAgent.xcodeproj already patched.');
}
