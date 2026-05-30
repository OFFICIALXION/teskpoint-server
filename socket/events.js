const jwt = require('jsonwebtoken')
const db   = require('../db')
const { getLeaderboard } = require('../utils/leaderboard')

module.exports = (io) => {
  // ── Socket 인증 미들웨어 ─────────────────────────────
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token
    if (!token) return next(new Error('인증이 필요합니다'))
    try {
      socket.user = jwt.verify(token, process.env.JWT_SECRET)
      next()
    } catch {
      next(new Error('유효하지 않은 토큰입니다'))
    }
  })

  io.on('connection', (socket) => {
    console.log(`🔌 Connected: ${socket.user.username} (${socket.id})`)

    // ── 방 입장 ────────────────────────────────────────
    socket.on('join-room', async (roomId) => {
      try {
        const { data: member } = await db
          .from('room_members').select('room_id')
          .eq('room_id', roomId).eq('user_id', socket.user.id).single()

        if (!member) { socket.emit('error-msg', '방 멤버가 아닙니다'); return }

        socket.join(`room:${roomId}`)
        socket.currentRoomId = roomId

        // 다른 멤버에게 입장 알림
        socket.to(`room:${roomId}`).emit('user-online', {
          userId: socket.user.id,
          username: socket.user.username,
        })

        // 최신 리더보드 전송
        const leaderboard = await getLeaderboard(roomId)
        socket.emit('leaderboard-update', leaderboard)

        console.log(`📍 ${socket.user.username} joined room ${roomId}`)
      } catch (err) {
        console.error('join-room error:', err)
      }
    })

    // ── 방 퇴장 ────────────────────────────────────────
    socket.on('leave-room', (roomId) => {
      socket.leave(`room:${roomId}`)
      socket.currentRoomId = null
    })

    // ── 이모지 반응 전송 ───────────────────────────────
    // 방 전체에 브로드캐스트 (대상 유저도 포함)
    socket.on('send-reaction', ({ roomId, targetUserId, targetUsername, emoji, label }) => {
      io.to(`room:${roomId}`).emit('receive-reaction', {
        fromUserId: socket.user.id,
        fromUsername: socket.user.username,
        targetUserId,
        targetUsername,
        emoji,
        label,
      })
    })

    // ── 리더보드 새로고침 요청 ─────────────────────────
    socket.on('request-leaderboard', async (roomId) => {
      try {
        const leaderboard = await getLeaderboard(roomId)
        io.to(`room:${roomId}`).emit('leaderboard-update', leaderboard)
      } catch (err) {
        console.error('request-leaderboard error:', err)
      }
    })

    socket.on('disconnect', () => {
      console.log(`❌ Disconnected: ${socket.user.username}`)
    })
  })
}
