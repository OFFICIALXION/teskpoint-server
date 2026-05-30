const db = require('../db')
const { getLeaderboard } = require('./leaderboard')

module.exports = (io) => {
  let lastDate = ''
  const eveningChecked = new Set() // `${roomId}-${date}`

  setInterval(async () => {
    const now     = new Date()
    const dateStr = now.toISOString().split('T')[0]
    const time    = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`

    if (dateStr !== lastDate) { lastDate = dateStr; eveningChecked.clear() }

    try {
      const { data: rooms } = await db.from('rooms').select('id, settings')
      if (!rooms) return

      for (const room of rooms) {
        const settings  = room.settings || {}
        const deadline  = settings.eveningDeadline || '22:00'
        const roomKey   = `${room.id}-${dateStr}`

        if (!eveningChecked.has(roomKey) && time >= deadline) {
          eveningChecked.add(roomKey)
          await processDeadline(io, room, dateStr, settings)
        }
      }
    } catch (err) {
      console.error('Deadline checker error:', err)
    }
  }, 60 * 1000)
}

async function processDeadline(io, room, dateStr, settings) {
  try {
    const { data: records } = await db
      .from('daily_records').select('*')
      .eq('room_id', room.id).eq('date', dateStr)

    if (!records?.length) return

    for (const record of records) {
      const pending = (record.tasks || []).filter(t => t.status === 'pending')
      if (!pending.length) continue

      const penalty      = pending.length * (settings.pointPenalty || 50)
      const updatedTasks = record.tasks.map(t =>
        t.status === 'pending' ? { ...t, status: 'missed' } : t
      )

      await db.from('daily_records').update({ tasks: updatedTasks }).eq('id', record.id)
      await db.rpc('increment_points', { p_user_id: record.user_id, p_room_id: room.id, p_amount: -penalty })
    }

    // 스트릭 업데이트
    const { data: members } = await db.from('room_members').select('user_id').eq('room_id', room.id)
    for (const { user_id } of members || []) {
      await updateStreak(user_id, room.id, dateStr)
    }

    // 브로드캐스트
    const leaderboard = await getLeaderboard(room.id)
    io.to(`room:${room.id}`).emit('leaderboard-update', leaderboard)
    io.to(`room:${room.id}`).emit('tasks-updated')

    console.log(`✅ Evening deadline processed for room ${room.id}`)
  } catch (err) {
    console.error('processDeadline error:', err)
  }
}

async function updateStreak(userId, roomId, dateStr) {
  try {
    const { data: record } = await db
      .from('daily_records').select('tasks')
      .eq('user_id', userId).eq('room_id', roomId).eq('date', dateStr).single()

    const tasks   = record?.tasks || []
    const allDone = tasks.length > 0 && tasks.every(t => t.status === 'done')

    const { data: stats } = await db
      .from('user_stats').select('streak, last_streak_date')
      .eq('user_id', userId).eq('room_id', roomId).single()

    if (allDone) {
      const yesterday = new Date(dateStr + 'T00:00:00')
      yesterday.setDate(yesterday.getDate() - 1)
      const yesterdayStr = yesterday.toISOString().split('T')[0]
      const newStreak = stats?.last_streak_date === yesterdayStr ? (stats?.streak || 0) + 1 : 1
      await db.from('user_stats')
        .update({ streak: newStreak, last_streak_date: dateStr })
        .eq('user_id', userId).eq('room_id', roomId)
    } else {
      await db.from('user_stats').update({ streak: 0 }).eq('user_id', userId).eq('room_id', roomId)
    }
  } catch (err) {
    console.error('updateStreak error:', err)
  }
}
