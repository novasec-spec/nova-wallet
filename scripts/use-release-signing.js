// Points the generated android/app/build.gradle release build at the keystore set in gradle.properties.
// Run after `npx expo prebuild`. Used by the GitHub workflow; you can run it locally too.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
let gradle = fs.readFileSync(file, 'utf8');

if (!gradle.includes('NW_STORE_FILE')) {
  gradle = gradle.replace(
    /signingConfigs\s*\{/,
    `signingConfigs {
        release {
            storeFile file(NW_STORE_FILE)
            storePassword NW_STORE_PASSWORD
            keyAlias NW_KEY_ALIAS
            keyPassword NW_KEY_PASSWORD
        }`,
  );
  // In the release buildType (inside buildTypes, not signingConfigs), swap the debug signing for the release one.
  const at = gradle.indexOf('buildTypes');
  if (at < 0) throw new Error('No buildTypes block in build.gradle');
  const head = gradle.slice(0, at);
  const tail = gradle
    .slice(at)
    .replace(/(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
  if (!tail.includes('signingConfig signingConfigs.release')) throw new Error('Could not switch the release build to release signing');
  gradle = head + tail;
  fs.writeFileSync(file, gradle);
  console.log('Release signing set up');
}
