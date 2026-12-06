/**
 * check-native-runtime.mjs — tout binaire natif de production se charge sous l'Electron qui l'exécutera.
 *
 * Le 2026-12-04, une montée de version de la pile Holepunch a remplacé trois
 * modules natifs (udx-native, rocksdb-native, fs-native-extensions) par des
 * prebuilds liés à un symbole de Node 22. Node 24, qui fait tourner les tests,
 * le possède : la suite entière est restée verte. Electron 31, qui fait tourner
 * l'application, ne le possède pas : chacun des trois tuait le processus au
 * chargement, sans un message. Un paquet construit depuis cet arbre n'aurait
 * pas démarré, et aucune vérification de l'époque ne l'aurait vu : les tests
 * tournent sous le Node du poste, les contrôles de paquet lisent l'asar sans
 * jamais charger ce qu'il contient.
 *
 * R1  chaque paquet de production (lockfile) qui embarque un fichier `.node`
 *     se charge, depuis son propre dossier, sous le binaire Electron du
 *     projet, en mode Node. Toutes les occurrences, imbriquées comprises : un
 *     paquet chargé par son nom depuis la racine ne voit que la copie du haut
 * R2  un paquet « chargé » sans qu'aucun des `.node` de son dossier ne passe
 *     par `process.dlopen` est un contrôle sans effet : refusé. La liste des
 *     modules du processus ne nomme pas les natifs en mode Node : seul
 *     `process.dlopen`, que tout `require('…node')` emprunte, en garde trace.
 * R3  aucun paquet natif détecté, un paquet obligatoire du lockfile absent de
 *     node_modules, un binaire Electron introuvable ou qui ne démarre pas :
 *     rien n'est vérifié, rien ne passe.
 *
 * Un plantage natif tue le processus sans rendre la main : chaque paquet a donc
 * son propre essai, et un coupable n'en masque pas un autre.
 *
 * Les trois versions sont tenues par `overrides` et déclarées en dépendances
 * directes dans package.json : l'override seul les imbrique sous leurs
 * dépendants, hors de portée des globs `asarUnpack`. Une montée d'Electron vers
 * un Node 22 ou plus les libère : ce contrôle reste le juge.
 *
 * Utilisation : node scripts/check-native-runtime.mjs [--root <dir>] [--electron <exe>]
 * Sortie : 0 si conforme, 1 sinon.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const argv = process.argv.slice(2)
const opt = (name) => {
  const i = argv.indexOf(name)
  return i !== -1 && argv[i + 1] ? argv[i + 1] : null
}
const ROOT = path.resolve(opt('--root') ?? process.cwd())
const DIR = (rel) => path.join(ROOT, rel)

const failures = []
const fail = (m) => { console.error('  ✗ ' + m); failures.push(m) }

// ——— Paquets de production qui embarquent un .node ———
const lockPath = DIR('package-lock.json')
if (!fs.existsSync(lockPath)) {
  console.error(`package-lock.json introuvable : ${lockPath}`)
  process.exit(1)
}
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'))
const nativeDirs = []
for (const [key, pkg] of Object.entries(lock.packages)) {
  if (!key.startsWith('node_modules/') || pkg.dev) continue
  const dir = DIR(key)
  if (!fs.existsSync(dir)) {
    // Un paquet optionnel d'une autre plateforme est légitimement absent ;
    // un paquet obligatoire absent, non.
    if (!pkg.optional) fail(`R1 ${key.slice('node_modules/'.length)}@${pkg.version} — déclaré dans le lockfile, absent de node_modules`)
    continue
  }
  const ships = (d, depth) => {
    if (depth > 3) return false
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name)
      if (entry.isFile() && entry.name.endsWith('.node')) return true
      if (entry.isDirectory() && ships(p, depth + 1)) return true
    }
    return false
  }
  if (ships(dir, 0)) nativeDirs.push({ key, dir, version: pkg.version })
}
nativeDirs.sort((a, b) => a.key.localeCompare(b.key))

// ——— Binaire Electron du projet ———
let electron = opt('--electron')
if (!electron) {
  const dist = DIR('node_modules/electron/dist')
  const name = path.join(DIR('node_modules/electron'), 'path.txt')
  if (!fs.existsSync(name) || !fs.existsSync(dist)) {
    console.error(`binaire Electron introuvable : ${dist} (npm ci le télécharge ; sans lui, ce contrôle ne prouve rien)`)
    process.exit(1)
  }
  electron = path.join(dist, fs.readFileSync(name, 'utf8').trim())
}
if (!fs.existsSync(electron)) {
  console.error(`binaire Electron introuvable : ${electron}`)
  process.exit(1)
}

console.log(`check-native-runtime — ${nativeDirs.length} paquet(s) natif(s) de production, chargés sous ${path.basename(electron)}`)

// ——— Chargement, un processus par paquet : un plantage natif tue le siens sans masquer les autres ———
const probe = `
  const fs = require('node:fs')
  const path = require('node:path')
  const item = JSON.parse(process.env.ASGARD_NATIVE_PROBE)
  const out = (s) => fs.writeSync(1, s + '\\n')
  const norm = (p) => path.normalize(p.replace(/^\\\\\\\\\\?\\\\/, '')).toLowerCase()
  // Node charge un .node depuis son chemin réel : sous un lien symbolique, il diffère du chemin demandé.
  const real = (p) => { try { return fs.realpathSync.native(p) } catch { return p } }
  const canon = (p) => norm(real(p))
  const loaded = []
  const dlopen = process.dlopen
  process.dlopen = function (mod, file) { loaded.push(file); return dlopen.apply(this, arguments) }
  try {
    require(item.dir)
    const mine = loaded.map(canon).filter((f) => f.startsWith(canon(item.dir) + path.sep))
    if (mine.length === 0) out('SANS-EFFET')
    else out('CHARGE ' + path.relative(canon(item.dir), mine[0]))
  } catch (e) {
    out('ERREUR ' + String(e && e.message).split(String.fromCharCode(10))[0].slice(0, 160))
  }
`
const runUnderElectron = (script, item) => spawnSync(electron, ['-e', script], {
  cwd: ROOT,
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ASGARD_NATIVE_PROBE: item, ELECTRON_NO_ATTACH_CONSOLE: '1' },
  encoding: 'utf8',
  timeout: 120000,
})

let electronVersion = 'inconnue'
const versions = runUnderElectron("process.stdout.write(JSON.stringify(process.versions))", 'null')
let parsed = null
try { parsed = JSON.parse(versions.stdout) } catch { parsed = null }
if (!parsed || typeof parsed.electron !== 'string') {
  // Un Electron qui ne démarre pas ferait porter à chaque module natif une
  // panne qui n'est pas la sienne (bibliothèque système absente, exécutable erroné).
  console.error(`le binaire Electron ne démarre pas (${versions.signal ? `signal ${versions.signal}` : `code ${versions.status}`}) : ${(versions.stderr || versions.stdout || '').split(/\r?\n/)[0]}`)
  console.error('sans lui, aucun binaire natif n\'est vérifié')
  process.exit(1)
}
electronVersion = parsed.electron

for (const d of nativeDirs) {
  const label = `${d.key.slice('node_modules/'.length)}@${d.version}`
  const run = runUnderElectron(probe, JSON.stringify({ dir: d.dir }))
  // Le verdict est la première ligne qui en porte un : une erreur JavaScript
  // arrive avec sa pile, et sa dernière ligne n'en dit rien.
  const line = (run.stdout || '').split(/\r?\n/).map((l) => l.trim()).find((l) => /^(CHARGE|SANS-EFFET|ERREUR)( |$)/.test(l)) ?? ''
  const m = /^(CHARGE|SANS-EFFET|ERREUR) ?(.*)$/.exec(line)
  if (!m) {
    fail(`R1 ${label} — plante le processus au chargement (${run.signal ? `signal ${run.signal}` : `code ${run.status}`})`)
  } else if (m[1] === 'CHARGE') {
    console.log(`  ${label} : chargé (${m[2]})`)
  } else if (m[1] === 'SANS-EFFET') {
    fail(`R2 ${label} — chargé sans qu'aucun de ses .node ne passe par process.dlopen`)
  } else {
    fail(`R1 ${label} — ${m[2]}`)
  }
}

if (nativeDirs.length === 0) fail('R1 — aucun paquet natif détecté dans le lockfile : le contrôle ne contrôle plus rien')

if (failures.length) {
  console.error(`${failures.length} violation(s) :`)
  console.error(`environnement : node ${process.version}, electron ${electronVersion}`)
  process.exit(1)
}
console.log(`OK — ${nativeDirs.length} binaire(s) natif(s) de production se chargent sous Electron ${electronVersion}`)
