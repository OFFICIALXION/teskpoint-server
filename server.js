require('dotenv').config()
const express    = require('express')
const http       = require('http')
const { Server } = require('socket.io')
const cors       = require('cors')

const authRoutes         = require('./routes/auth')
const roomRoutes         = require('./routes/rooms')
const taskRoutes         = require('./routes/tasks')
const emojiRoutes        = require('./routes/emojis')
const setupSocketEvents  = require('./socket/events')
const startDeadlineChecker = require('./utils/deadlineChecker')

const app    = express()
const server = http.createServer(app)
const io     = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || '*',
    methods: ['GET', 'POST'],
    credentials: true,
  }
})

// io를 라우트에서 접근 가능하게
app.locals.io = io

app.use(cors({ origin: process.env.FRONTEND_URL || '*', credentials: true }))
app.use(express.json())

// 헬스체크 (UptimeRobot keep-alive용)
app.get('/',     (_, res) => res.json({ status: '🚀 TaskPoint Server Running', time: new Date().toISOString() }))
app.get('/ping', (_, res) => res.json({ pong: true, time: new Date().toISOString() }))

// API 라우트
app.use('/api/auth',   authRoutes)
app.use('/api/rooms',  roomRoutes)
app.use('/api/tasks',  taskRoutes)
app.use('/api/emojis', emojiRoutes)

// Socket.IO 이벤트
setupSocketEvents(io)

// 자동 마감 처리 (1분마다 실행)
startDeadlineChecker(io)

const PORT = process.env.PORT || 3001
server.listen(PORT, () => {
  console.log(`✅ TaskPoint server running on port ${PORT}`)
})
