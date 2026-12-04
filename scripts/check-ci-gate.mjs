/**
 * check-ci-gate.mjs — un workflow qui empaquette ne peut plus livrer sans passer les contrôles.
 *
 * Jusqu'au 2026-12-04, les deux workflows de construction installaient avec
 * `npm install` (le lockfile versionné n'était donc pas celui que la CI
 * installait) et empaquaient sans jouer un seul test ni le lint : la porte
 * `check:all` n'existait que sur le poste de développement, où chacun
 * décide de la jouer ou non.
 *
 * R1  l'installation passe par `npm ci` : jamais un `npm install` nu
 * R2  `npm run check:all` et `npm test` sont joués tous les deux, AVANT l'étape
 *     qui appelle electron-builder
 * R3  l'étape electron-builder porte `--publish never` : sans GH_TOKEN elle
 *     échouerait après avoir construit, avec un token elle publierait une
 *     release que personne n'a relue
 * R4  chaque dépôt d'artefact exige des fichiers (`if-no-files-found: error`) :
 *     un glob qui ne résout plus doit arrêter, pas produire un artefact vide
 *
 * S'applique à tout fichier de `.github/workflows/` qui appelle electron-builder.
 * Utilisation : node scripts/check-ci-gate.mjs [--root <dir>]
 * Sortie : 0 si conforme, 1 sinon.
 */
import fs from 'node:fs'
import path from 'node:path'

const argv = process.argv.slice(2)
const ri = argv.indexOf('--root')
const ROOT = ri !== -1 && argv[ri + 1] ? path.resolve(argv[ri + 1]) : process.cwd()
const DIR = path.join(ROOT, '.github', 'workflows')

// Les fins de ligne sont normalisées : un fichier CRLF dans l'arbre de travail
// laisse un `\r` en fin de ligne que `$` refuse de franchir.
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n')

const failures = []
if (!fs.existsSync(DIR)) {
  console.error(`.github/workflows introuvable : ${DIR}`)
  process.exit(1)
}

// Numéro de ligne de chaque exécution, hors commentaires (`#` en tête).
const steps = (file) => {
  const out = []
  file.split('\n').forEach((line, i) => {
    if (/^\s*#/.test(line)) return
    const m = /^\s*(?:- )?run:\s*(.*)$/.exec(line)
    if (m && m[1].trim()) out.push({ line: i + 1, cmd: m[1].trim() })
  })
  return out
}

let packaging = 0
for (const name of fs.readdirSync(DIR).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))) {
  const file = read(path.join(DIR, name))
  const text = file.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')
  if (!/electron-builder/.test(text)) continue
  packaging++

  const where = (n) => `${name}:${n}`
  const install = steps(file).filter((s) => /^npm (ci|install)\b/.test(s.cmd))
  const pack = steps(file).find((s) => /electron-builder/.test(s.cmd))
  const packLine = pack ? pack.line : Infinity

  // ——— R1 : npm ci, jamais npm install nu ———
  for (const s of install) {
    if (/^npm install(\s|$)/.test(s.cmd)) {
      failures.push(`R1 ${where(s.line)} — « ${s.cmd} » : la CI n'installe pas le lockfile versionné (npm ci)`)
    }
  }
  if (!install.some((s) => /^npm ci(\s|$)/.test(s.cmd))) {
    failures.push(`R1 ${name} — aucune étape « npm ci » avant l'empaquetage`)
  }

  // ——— R2 : la porte complète, avant l'empaquetage ———
  for (const gate of ['npm run check:all', 'npm test']) {
    const s = steps(file).find((x) => x.cmd === gate)
    if (!s) {
      failures.push(`R2 ${name} — « ${gate} » n'est pas joué : un paquet peut partir sans lint, types ni tests`)
    } else if (s.line > packLine) {
      failures.push(`R2 ${where(s.line)} — « ${gate} » arrive APRÈS electron-builder (${where(pack.line)}) : il ne protège rien`)
    }
  }

  // ——— R3 : jamais de publication depuis la CI ———
  if (pack && !/--publish[= ]never/.test(pack.cmd)) {
    failures.push(`R3 ${where(pack.line)} — electron-builder sans « --publish never »`)
  }

  // ——— R4 : un dépôt d'artefact sans fichier est un échec ———
  const uploads = text.split('- uses: actions/upload-artifact').slice(1)
  if (!uploads.length) {
    failures.push(`R4 ${name} — aucun dépôt d'artefact : le paquet construit n'est jamais récupéré`)
  }
  for (const [i, body] of uploads.entries()) {
    const step = body.split(/\n\s*- (?:uses|name|run):/)[0]
    if (!/if-no-files-found:\s*error/.test(step)) {
      failures.push(`R4 ${name} — dépôt d'artefact n°${i + 1} sans « if-no-files-found: error » : un glob muet donne un artefact vide`)
    }
  }
}

console.log(`check-ci-gate — ${packaging} workflow(s) d'empaquetage analysé(s)`)
if (!packaging) {
  failures.push('aucun workflow n\u2019appelle electron-builder : la règle ne contrôle plus rien')
}
if (failures.length) {
  console.error(`${failures.length} violation(s) :`)
  for (const f of failures) console.error('  ✗ ' + f)
  process.exit(1)
}
console.log('OK — chaque empaquetage installe le lockfile versionné et passe les contrôles avant de construire')
