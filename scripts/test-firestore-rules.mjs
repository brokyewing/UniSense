import assert from 'node:assert/strict'

const PROJECT_ID = 'demo-unisense'
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085'
const BASE_URL = `http://${EMULATOR_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents`

function makeEmulatorJwt({ uid, email, emailVerified = false }) {
  const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'none', typ: 'JWT' }
  const payload = {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    auth_time: now,
    user_id: uid,
    sub: uid,
    iat: now,
    exp: now + 3600,
    ...(email ? { email } : {}),
    email_verified: emailVerified,
    firebase: { sign_in_provider: 'password', identities: {} },
  }
  return `${b64url(header)}.${b64url(payload)}.`
}

async function fsReq(method, docPath, fields = null, token = null) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const opts = { method, headers }
  if (fields !== null) {
    opts.body = JSON.stringify({ fields })
  }
  const resp = await fetch(`${BASE_URL}/${docPath}`, opts)
  return resp.status
}

const tokU1 = makeEmulatorJwt({ uid: 'u1', email: 'u1@test.com', emailVerified: true })
const tokU2 = makeEmulatorJwt({ uid: 'u2', email: 'u2@test.com', emailVerified: true })
const tokU3Unverified = makeEmulatorJwt({ uid: 'u3', email: 'u3@test.com', emailVerified: false })

// 1. Anonim okuma ve yazma reddedilmeli (403)
assert.strictEqual(await fsReq('GET', 'users/u1'), 403, 'anonim users/u1 okuma 403 dönmeli')
assert.strictEqual(
  await fsReq('PATCH', 'users/u1', { displayName: { stringValue: 'Misafir' } }),
  403,
  'anonim users/u1 yazma 403 dönmeli',
)

// 2. Doğrulanmış sahip u1 kendi users/u1 dokümanını yazabilmeli (200)
assert.strictEqual(
  await fsReq(
    'PATCH',
    'users/u1',
    {
      displayName: { stringValue: 'Aday Bir' },
      email: { stringValue: 'u1@test.com' },
      emailReminders: { booleanValue: true },
    },
    tokU1,
  ),
  200,
  'sahip u1 verified e-posta ile kendi profilini yazabilmeli',
)

// 3. Başka kullanıcı u2, users/u1 dokümanını okuyamamalı ve yazamamalı (403)
assert.strictEqual(await fsReq('GET', 'users/u1', null, tokU2), 403, 'u2 başkasının users/u1 dokümanını okuyamamalı')
assert.strictEqual(
  await fsReq('PATCH', 'users/u1', { displayName: { stringValue: 'Hack' } }, tokU2),
  403,
  'u2 başkasının users/u1 dokümanını yazamamalı',
)

// 4. Doğrulanmamış e-postalı u3 emailReminders: true açamamalı (403)
assert.strictEqual(
  await fsReq(
    'PATCH',
    'users/u3',
    {
      displayName: { stringValue: 'Doğrulanmamış' },
      email: { stringValue: 'u3@test.com' },
      emailReminders: { booleanValue: true },
    },
    tokU3Unverified,
  ),
  403,
  'email_verified=false kullanıcı emailReminders=true yazamamalı',
)

// 5. plan_config yalnız doc == 'genel' için yazılabilmeli
assert.strictEqual(
  await fsReq('PATCH', 'users/u1/plan_config/genel', { track: { stringValue: 'YKS' } }, tokU1),
  200,
  'plan_config/genel yazılabilmeli',
)
assert.strictEqual(
  await fsReq('PATCH', 'users/u1/plan_config/baska', { track: { stringValue: 'YKS' } }, tokU1),
  403,
  'plan_config/baska reddedilmeli',
)

// 6. siralama/{uid} geçerli takma adı kabul edip marka/admin taklidini reddetmeli
assert.strictEqual(
  await fsReq(
    'PATCH',
    'siralama/u1',
    {
      ad: { stringValue: 'Aday42' },
      seviye: { integerValue: '2' },
      xp: { integerValue: '120' },
    },
    tokU1,
  ),
  200,
  'geçerli siralama/u1 yazılabilmeli',
)
assert.strictEqual(
  await fsReq(
    'PATCH',
    'siralama/u1',
    {
      ad: { stringValue: 'UniSenseAdmin' },
      seviye: { integerValue: '2' },
      xp: { integerValue: '120' },
    },
    tokU1,
  ),
  403,
  'admin/unisense taklidi siralama/u1 reddedilmeli',
)

// 7. Tanımsız kök koleksiyon reddedilmeli (403)
assert.strictEqual(
  await fsReq('PATCH', 'gizli/doc1', { a: { stringValue: 'b' } }, tokU1),
  403,
  'tanımsız kök koleksiyon reddedilmeli',
)

console.log('✓ 7 Firestore Emulator rules unit tests passed!')
