const router         = require('express').Router()
const authMiddleware = require('../middleware/auth')
const db             = require('../db')
const { getLeaderboard } = require('../utils/leaderboard')

function today()   { return new Date().toISOString().split('T')[0] }
function nowTime() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}
function isPastTime(dl) { return nowTime() > dl }

// ── 오늘 태스크 조회 ─────────────────────────────────────
router.get('/today/:roomId', authMiddleware, async (req, res) => {
  try {
    const { data, error } = await db
      .from('daily_records')
      .select('*')
      .eq('user_id', req.user.id)
      .eq('room_id', req.params.roomId)
      .eq('date', today())
      .single()

    if (error && error.code !== 'PGRST116') throw error
    res.json(data || { tasks: [], declared: false, declare_bonus_applied: false, perfect_bonus_applied: false })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 태스크 저장 (선언) ───────────────────────────────────
router.post('/save', authMiddleware, async (req, res) => {
  const { roomId, newTasks } = req.body
  if (!roomId) return res.status(400).json({ error: 'roomId가 필요합니다' })
  if (!Array.isArray(newTasks) || newTasks.length === 0) {
    return res.status(400).json({ error: '태스크를 입력해주세요' })
  }

  try {
    const { data: room } = await db.from('rooms').select('settings').eq('id', roomId).single()
    const settings = room?.settings || {}
    const isOnTime = !isPastTime(settings.morningDeadline || '09:00')

    const { data: existing } = await db
      .from('daily_records')
      .select('*')
      .eq('user_id', req.user.id)
      .eq('room_id', roomId)
      .eq('date', today())
      .single()

    const alreadyHadBonus = existing?.declare_bonus_applied || false
    const newDeclareBonus = !alreadyHadBonus && isOnTime && !existing?.declared
    const combinedTasks   = [...(existing?.tasks || []), ...newTasks]

    const { error } = await db
      .from('daily_records')
      .upsert({
        user_id: req.user.id,
        room_id: roomId,
        date: today(),
        tasks: combinedTasks,
        declared: true,
        declare_bonus_applied: alreadyHadBonus || newDeclareBonus,
        perfect_bonus_applied: existing?.perfect_bonus_applied || false,
      }, { onConflict: 'user_id,room_id,date' })

    if (error) throw error

    if (newDeclareBonus) {
      await db.rpc('increment_points', {
        p_user_id: req.user.id, p_room_id: roomId,
        p_amount: settings.pointDeclareBonus || 20
      })
    }

    const leaderboard = await getLeaderboard(roomId)
    req.app.locals.io.to(`room:${roomId}`).emit('leaderboard-update', leaderboard)

    res.json({ success: true, newDeclareBonus, bonusAmount: settings.pointDeclareBonus || 20 })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 태스크 완료 ──────────────────────────────────────────
router.post('/complete', authMiddleware, async (req, res) => {
  const { roomId, taskId, note } = req.body
  if (!roomId || !taskId) return res.status(400).json({ error: 'roomId, taskId가 필요합니다' })

  try {
    const { data: room } = await db.from('rooms').select('settings').eq('id', roomId).single()
    const settings = room?.settings || {}

    const { data: record } = await db
      .from('daily_records')
      .select('*')
      .eq('user_id', req.user.id)
      .eq('room_id', roomId)
      .eq('date', today())
      .single()

    if (!record?.tasks) return res.status(400).json({ error: '오늘의 태스크가 없습니다' })

    const task = record.tasks.find(t => t.id === taskId)
    if (!task)              return res.status(404).json({ error: '태스크를 찾을 수 없습니다' })
    if (task.status === 'done') return res.status(400).json({ error: '이미 완료된 태스크입니다' })

    const updatedTasks = record.tasks.map(t =>
      t.id === taskId ? { ...t, status: 'done', note: note || '', doneTime: nowTime() } : t
    )

    const allDone  = updatedTasks.every(t => t.status === 'done')
    let bonusPoints = 0
    let perfectBonusApplied = record.perfect_bonus_applied

    if (allDone && !record.perfect_bonus_applied) {
      bonusPoints = settings.pointPerfectBonus || 50
      perfectBonusApplied = true
    }

    await db
      .from('daily_records')
      .update({ tasks: updatedTasks, perfect_bonus_applied: perfectBonusApplied })
      .eq('user_id', req.user.id).eq('room_id', roomId).eq('date', today())

    const earned = (settings.pointPerTask || 100) + bonusPoints
    await db.rpc('increment_points', { p_user_id: req.user.id, p_room_id: roomId, p_amount: earned })

    const { data: stats } = await db
      .from('user_stats').select('total_points')
      .eq('user_id', req.user.id).eq('room_id', roomId).single()

    const leaderboard = await getLeaderboard(roomId)
    req.app.locals.io.to(`room:${roomId}`).emit('leaderboard-update', leaderboard)
    req.app.locals.io.to(`room:${roomId}`).emit('task-completed', {
      userId: req.user.id,
      username: req.user.username,
      taskDesc: task.desc,
      points: earned,
      isBonus: bonusPoints > 0,
    })

    res.json({ points: earned, isBonus: bonusPoints > 0, totalPoints: stats?.total_points || 0, taskDesc: task.desc })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 완료 취소 ────────────────────────────────────────────
router.post('/undo', authMiddleware, async (req, res) => {
  const { roomId, taskId } = req.body
  if (!roomId || !taskId) return res.status(400).json({ error: 'roomId, taskId가 필요합니다' })

  try {
    const { data: room } = await db.from('rooms').select('settings').eq('id', roomId).single()
    const settings = room?.settings || {}

    const { data: record } = await db
      .from('daily_records').select('*')
      .eq('user_id', req.user.id).eq('room_id', roomId).eq('date', today()).single()

    if (!record?.tasks) return res.status(400).json({ error: '오늘의 태스크가 없습니다' })

    const task = record.tasks.find(t => t.id === taskId)
    if (!task || task.status !== 'done') return res.status(400).json({ error: '완료된 태스크가 아닙니다' })

    const updatedTasks = record.tasks.map(t =>
      t.id === taskId ? { ...t, status: 'pending', note: '', doneTime: null } : t
    )

    let deductAmount = settings.pointPerTask || 100
    let perfectBonusApplied = record.perfect_bonus_applied

    if (record.perfect_bonus_applied) {
      deductAmount += settings.pointPerfectBonus || 50
      perfectBonusApplied = false
    }

    await db
      .from('daily_records')
      .update({ tasks: updatedTasks, perfect_bonus_applied: perfectBonusApplied })
      .eq('user_id', req.user.id).eq('room_id', roomId).eq('date', today())

    await db.rpc('increment_points', { p_user_id: req.user.id, p_room_id: roomId, p_amount: -deductAmount })

    const { data: stats } = await db
      .from('user_stats').select('total_points')
      .eq('user_id', req.user.id).eq('room_id', roomId).single()

    const leaderboard = await getLeaderboard(roomId)
    req.app.locals.io.to(`room:${roomId}`).emit('leaderboard-update', leaderboard)

    res.json({ success: true, totalPoints: stats?.total_points || 0 })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

// ── 기록 조회 (최근 30일) ────────────────────────────────
router.get('/history/:roomId', authMiddleware, async (req, res) => {
  try {
    const { data, error } = await db
      .from('daily_records')
      .select('*')
      .eq('user_id', req.user.id)
      .eq('room_id', req.params.roomId)
      .order('date', { ascending: false })
      .limit(30)

    if (error) throw error
    res.json(data || [])
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: '서버 오류가 발생했습니다' })
  }
})

module.exports = router
