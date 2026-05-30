const db = require('../db')

async function getLeaderboard(roomId) {
  const today = new Date().toISOString().split('T')[0]

  const { data: stats } = await db
    .from('user_stats')
    .select('total_points, streak, last_streak_date, user:users(id, username)')
    .eq('room_id', roomId)
    .order('total_points', { ascending: false })

  const { data: todayRecords } = await db
    .from('daily_records')
    .select('user_id, tasks, declared, perfect_bonus_applied')
    .eq('room_id', roomId)
    .eq('date', today)

  const todayMap = {}
  ;(todayRecords || []).forEach(r => { todayMap[r.user_id] = r })

  return (stats || []).map((s, index) => {
    const rec = todayMap[s.user.id] || {}
    const tasks = rec.tasks || []
    const done = tasks.filter(t => t.status === 'done').length
    return {
      rank: index + 1,
      userId: s.user.id,
      username: s.user.username,
      totalPoints: s.total_points,
      streak: s.streak || 0,
      todayDone: done,
      todayTotal: tasks.length,
      todayDeclared: rec.declared || false,
      todayPerfect: rec.perfect_bonus_applied || false,
    }
  })
}

module.exports = { getLeaderboard }
