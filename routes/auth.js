const router         = require('express').Router()
const bcrypt         = require('bcryptjs')
const jwt            = require('jsonwebtoken')
const db             = require('../db')
const authMiddleware = require('../middleware/auth')

// ── 회원가입 ─────────────────────────────────────────────
router.post('/signup', async (req, res) => {
  const { username, password } = req.body
  if (!username?.trim() || !password) {
    return res.status(400).json({ error: '아이디와 비밀번호를 입력해주세요' })
  }
  if (username.trim().length < 2 || username.trim().length > 20) {
    return res.status(400).json({ error: '아이디는 2~20자로 입력해주세요' })
  }
  if (password.length < 4) {
    return res.status(400).json({ error: '비밀번호는 4자 이상이어야 해요' })
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10)
    const { data, error } = await db
      .from('users')
      .insert({ username: username.trim(), password_hash: passwordHash })
      .select('id, username')
      .single()

    if (error) {
      if (error.code === '23505') return res.status(400).json({ error: '이미 사용 중인 아이디입니다' })
      throw error
    }

    const token = jwt.sign({ id: data.id, username: data.username }, process.env.JWT_SECRET, { expiresIn: '30d' })
    res.json({ token, user: data })
  } catch (err) {
    console.error('signup:', err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 로그인 ───────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { username, password } = req.body
  if (!username || !password) return res.status(400).json({ error: '아이디와 비밀번호를 입력해주세요' })

  try {
    const { data: user, error } = await db
      .from('users')
      .select('id, username, password_hash')
      .eq('username', username.trim())
      .single()

    if (error || !user) return res.status(401).json({ error: '아이디 또는 비밀번호가 틀렸어요' })

    const valid = await bcrypt.compare(password, user.password_hash)
    if (!valid) return res.status(401).json({ error: '아이디 또는 비밀번호가 틀렸어요' })

    const token = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_SECRET, { expiresIn: '30d' })
    res.json({ token, user: { id: user.id, username: user.username } })
  } catch (err) {
    console.error('login:', err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 현재 유저 정보 ───────────────────────────────────────
router.get('/me', authMiddleware, (req, res) => {
  res.json({ id: req.user.id, username: req.user.username })
})

module.exports = router
