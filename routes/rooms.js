const router         = require('express').Router()
const authMiddleware = require('../middleware/auth')
const db             = require('../db')
const { getLeaderboard } = require('../utils/leaderboard')

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // 헷갈리는 문자 제외
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

// ── 내 방 목록 ───────────────────────────────────────────
router.get('/my', authMiddleware, async (req, res) => {
  try {
    const { data, error } = await db
      .from('room_members')
      .select('room:rooms(id, name, code, host_id, settings, created_at)')
      .eq('user_id', req.user.id)

    if (error) throw error
    res.json((data || []).map(d => d.room).filter(Boolean))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 방 생성 ──────────────────────────────────────────────
router.post('/create', authMiddleware, async (req, res) => {
  const { name, settings } = req.body
  if (!name?.trim()) return res.status(400).json({ error: '방 이름을 입력해주세요' })

  try {
    const code = generateCode()
    const defaultSettings = {
      pointPerTask: 100, pointPenalty: 50,
      pointDeclareBonus: 20, pointPerfectBonus: 50,
      morningDeadline: '09:00', eveningDeadline: '22:00',
    }

    const { data: room, error: roomErr } = await db
      .from('rooms')
      .insert({ code, name: name.trim(), host_id: req.user.id, settings: settings || defaultSettings })
      .select()
      .single()

    if (roomErr) throw roomErr

    await db.from('room_members').insert({ room_id: room.id, user_id: req.user.id })
    await db.from('user_stats').insert({ user_id: req.user.id, room_id: room.id, total_points: 0, streak: 0 })

    res.json(room)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 방 참가 ──────────────────────────────────────────────
router.post('/join', authMiddleware, async (req, res) => {
  const { code } = req.body
  if (!code?.trim()) return res.status(400).json({ error: '초대 코드를 입력해주세요' })

  try {
    const { data: room, error: roomErr } = await db
      .from('rooms')
      .select('*')
      .eq('code', code.trim().toUpperCase())
      .single()

    if (roomErr || !room) return res.status(404).json({ error: '존재하지 않는 방 코드입니다' })

    const { data: existing } = await db
      .from('room_members')
      .select('room_id')
      .eq('room_id', room.id)
      .eq('user_id', req.user.id)
      .single()

    if (existing) return res.status(400).json({ error: '이미 참가한 방입니다' })

    await db.from('room_members').insert({ room_id: room.id, user_id: req.user.id })
    await db.from('user_stats').upsert({ user_id: req.user.id, room_id: room.id, total_points: 0, streak: 0 })

    // 방에 있는 사람들에게 새 멤버 알림
    req.app.locals.io.to(`room:${room.id}`).emit('user-joined', { username: req.user.username })

    res.json(room)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 방 정보 조회 ─────────────────────────────────────────
router.get('/:roomId', authMiddleware, async (req, res) => {
  try {
    const { data: member } = await db
      .from('room_members')
      .select('room_id')
      .eq('room_id', req.params.roomId)
      .eq('user_id', req.user.id)
      .single()

    if (!member) return res.status(403).json({ error: '접근 권한이 없습니다' })

    const { data: room, error } = await db
      .from('rooms')
      .select('*')
      .eq('id', req.params.roomId)
      .single()

    if (error || !room) return res.status(404).json({ error: '방을 찾을 수 없습니다' })
    res.json(room)
  } catch (err) {
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 리더보드 ─────────────────────────────────────────────
router.get('/:roomId/leaderboard', authMiddleware, async (req, res) => {
  try {
    const { data: member } = await db
      .from('room_members')
      .select('room_id')
      .eq('room_id', req.params.roomId)
      .eq('user_id', req.user.id)
      .single()

    if (!member) return res.status(403).json({ error: '접근 권한이 없습니다' })

    const data = await getLeaderboard(req.params.roomId)
    res.json(data)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 방 설정 업데이트 (방장만) ────────────────────────────
router.put('/:roomId/settings', authMiddleware, async (req, res) => {
  try {
    const { data: room } = await db.from('rooms').select('host_id').eq('id', req.params.roomId).single()
    if (!room || room.host_id !== req.user.id) {
      return res.status(403).json({ error: '방장만 설정을 변경할 수 있습니다' })
    }

    const { data, error } = await db
      .from('rooms')
      .update({ settings: req.body.settings })
      .eq('id', req.params.roomId)
      .select()
      .single()

    if (error) throw error

    req.app.locals.io.to(`room:${req.params.roomId}`).emit('room-settings-updated', data.settings)
    res.json(data)
  } catch (err) {
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

module.exports = router
