const router         = require('express').Router()
const authMiddleware = require('../middleware/auth')
const db             = require('../db')

// ── 내 이모지 목록 ───────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
  const { data, error } = await db
    .from('custom_emojis')
    .select('*')
    .eq('user_id', req.user.id)
    .order('created_at', { ascending: true })

  if (error) return res.status(500).json({ error: '서버 오류' })
  res.json(data || [])
})

// ── 이모지 생성 ──────────────────────────────────────────
router.post('/', authMiddleware, async (req, res) => {
  const { emoji, label } = req.body
  if (!emoji?.trim() || !label?.trim()) {
    return res.status(400).json({ error: '이모지와 이름을 입력해주세요' })
  }

  const { count } = await db
    .from('custom_emojis')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', req.user.id)

  if (count >= 20) return res.status(400).json({ error: '이모지는 최대 20개까지 만들 수 있어요' })

  const { data, error } = await db
    .from('custom_emojis')
    .insert({ user_id: req.user.id, emoji: emoji.trim(), label: label.trim() })
    .select()
    .single()

  if (error) return res.status(500).json({ error: '서버 오류' })
  res.json(data)
})

// ── 이모지 삭제 ──────────────────────────────────────────
router.delete('/:id', authMiddleware, async (req, res) => {
  await db
    .from('custom_emojis')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)

  res.json({ success: true })
})

module.exports = router
