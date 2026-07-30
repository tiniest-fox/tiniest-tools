/**
 * Small argv parser. `--flag`, `--key value`, `--key=value`, `-p 3000`, and
 * repeated keys collapse into an array.
 */
export function parseArgs(argv, { booleans = [], alias = {} } = {}) {
  const flags = {}
  const positional = []

  const set = (key, value) => {
    const name = alias[key] ?? key
    if (name in flags) {
      flags[name] = Array.isArray(flags[name]) ? [...flags[name], value] : [flags[name], value]
    } else {
      flags[name] = value
    }
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('-') || arg === '-') {
      positional.push(arg)
      continue
    }
    const bare = arg.replace(/^--?/, '')
    const [key, inline] = bare.includes('=') ? [bare.slice(0, bare.indexOf('=')), bare.slice(bare.indexOf('=') + 1)] : [bare, undefined]
    const name = alias[key] ?? key

    if (inline !== undefined) {
      set(key, inline)
    } else if (booleans.includes(name)) {
      set(key, true)
    } else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('-')) {
      set(key, argv[++i])
    } else {
      set(key, true)
    }
  }

  return { flags, positional }
}

export function asList(value) {
  if (value === undefined) return []
  return Array.isArray(value) ? value : [value]
}
