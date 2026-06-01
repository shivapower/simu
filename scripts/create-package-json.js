import * as fs from 'fs';
import * as path from 'path';

const distDir = path.join(process.cwd(), 'dist');
const srcDir = path.join(process.cwd(), 'src');
const packageJsonContent = JSON.stringify({ type: 'module' }, null, 2);

// List of directories that need package.json files
const directories = ['cli', 'config', 'daemon', 'gui', 'ipc', 'state-machine', 'trace'];

for (const dir of directories) {
  const dirPath = path.join(distDir, dir);
  const packageJsonPath = path.join(dirPath, 'package.json');

  // Create the package.json file if it doesn't exist
  if (!fs.existsSync(packageJsonPath)) {
    fs.writeFileSync(packageJsonPath, packageJsonContent, 'utf-8');
  }
}

console.log('Created package.json files for ES modules');

// Copy GUI static files (HTML, CSS, client-side JS) from src/gui to dist/gui
const guiStaticFiles = ['index.html', 'app.js', 'styles.css'];
const guiSrcDir = path.join(srcDir, 'gui');
const guiDistDir = path.join(distDir, 'gui');

for (const file of guiStaticFiles) {
  const srcPath = path.join(guiSrcDir, file);
  const distPath = path.join(guiDistDir, file);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, distPath);
    console.log(`Copied ${file} to dist/gui/`);
  }
}