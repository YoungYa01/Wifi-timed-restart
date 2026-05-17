import { root, useEffect, useRef, useState } from '@lynx-js/react'
import './App.css'

type LogItem = {
    id: number
    trigger: 'manual' | 'schedule'
    time: string
    ok: boolean
    message: string
}

const DEFAULT_API_URL = 'http://192.168.124.1/goform/aspForm'

const ROUTER_REBOOT_BODY =
    'CMD=Reboot_Router' +
    '&GO=do_rst.asp' +
    '&SET0=RebootRouter=1' +
    '&nowait=1' +
    '&location_addr=http://192.168.124.1/home.asp'


function pad(n: number) {
    return n < 10 ? `0${n}` : `${n}`
}

function formatTime(hour: number, minute: number) {
    return `${pad(hour)}:${pad(minute)}`
}

function makeNumberList(start: number, end: number) {
    const result: number[] = []

    for (let i = start; i <= end; i += 1) {
        result.push(i)
    }

    return result
}

function hasTime(list: string[], target: string) {
    return list.indexOf(target) !== -1
}

function sortTimes(list: string[]) {
    return list.slice().sort()
}

function getHM(date = new Date()) {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function getYMD(date = new Date()) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function getFullTime(date = new Date()) {
    return `${getYMD(date)} ${getHM(date)}:${pad(date.getSeconds())}`
}

function isValidTime(value: string) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function parseTimes(input: string) {
    const result: string[] = []
    const seen: Record<string, boolean> = {}

    input
        .split(/[,\s，、;；]+/)
        .map(item => item.trim())
        .filter(Boolean)
        .forEach(item => {
            if (isValidTime(item) && !seen[item]) {
                seen[item] = true
                result.push(item)
            }
        })

    return result.sort()
}

export function App() {
    const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL)

    const [times, setTimes] = useState<string[]>(['06:00'])

    const [showTimePicker, setShowTimePicker] = useState(false)
    const [selectedHour, setSelectedHour] = useState(6)
    const [selectedMinute, setSelectedMinute] = useState(0)

    const [enabled, setEnabled] = useState(true)
    const [loading, setLoading] = useState(false)
    const [logs, setLogs] = useState<LogItem[]>([])

    const runningRef = useRef(false)
    const executedRef = useRef<Record<string, boolean>>({})

    const addLog = (item: Omit<LogItem, 'id' | 'time'>) => {
        setLogs(prev => [
            {
                id: Date.now(),
                time: getFullTime(),
                ...item,
            },
            ...prev,
        ].slice(0, 20))
    }

    const hourList = makeNumberList(0, 23)
    const minuteList = makeNumberList(0, 59)

    const addSelectedTime = () => {
        const value = formatTime(selectedHour, selectedMinute)

        if (hasTime(times, value)) {
            addLog({
                trigger: 'manual',
                ok: false,
                message: `重启时间 ${value} 已存在，无需重复添加`,
            })
            return
        }

        setTimes(sortTimes(times.concat(value)))
        executedRef.current = {}

        addLog({
            trigger: 'manual',
            ok: true,
            message: `已添加重启时间：${value}`,
        })

        setShowTimePicker(false)
    }

    const removeTime = (value: string) => {
        const nextTimes = times.filter(item => item !== value)

        setTimes(nextTimes)
        executedRef.current = {}

        addLog({
            trigger: 'manual',
            ok: true,
            message: `已删除重启时间：${value}`,
        })
    }

    const requestApi = async (trigger: 'manual' | 'schedule') => {
        if (runningRef.current) {
            addLog({
                trigger,
                ok: false,
                message: '已有请求进行中，已跳过本次触发',
            })
            return
        }

        runningRef.current = true
        setLoading(true)

        try {
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'User-Agent':
                        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Referer': 'http://192.168.124.1/device_restart.asp',
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Cookie':
                        'PSWMOBILEFLAG=true; USERLOGINIDFLAG=; LOGIN_PSD_REM_FLAG=',
                },
                body: ROUTER_REBOOT_BODY,
            })

            let text = ''

            try {
                text = await response.text()
            } catch (error) {
                text = ''
            }

            addLog({
                trigger,
                ok: response.ok,
                message: response.ok
                    ? `重启指令发送成功：${text || '路由器无返回内容'}`
                    : `重启指令发送失败：HTTP ${response.status} ${text}`,
            })
        } catch (error) {
            addLog({
                trigger,
                ok: false,
                message: `请求异常：${String(error)}`,
            })
        } finally {
            runningRef.current = false
            setLoading(false)
        }
    }

    useEffect(() => {
        if (!enabled) return

        const timerId = setInterval(() => {
            const now = new Date()
            const hm = getHM(now)

            if (times.indexOf(hm) === -1) return

            const executeKey = `${getYMD(now)} ${hm}`

            // 防止同一分钟内重复触发
            if (executedRef.current[executeKey]) return

            executedRef.current[executeKey] = true
            requestApi('schedule')
        }, 1000)

        return () => {
            clearInterval(timerId)
        }
    }, [enabled, times, apiUrl])

    return (
        <view className="page">
            <text className="title">接口定时请求工具</text>

            <view className="card">
                <text className="label">接口地址</text>
                <input
                    className="input"
                    placeholder={apiUrl || "请输入接口地址"}
                    bindinput={(res: any) => {
                        setApiUrl(res.detail.value)
                    }}
                />

                <view className="button primary" bindtap={() => requestApi('manual')}>
                    <text className="buttonText">
                        {loading ? '请求中...' : '立即请求'}
                    </text>
                </view>
            </view>

            <view className="card">
                <text className="label">重启时间</text>

                <view className="timeList">
                    {times.length === 0 ? (
                        <text className="hint">暂无重启时间，请先添加</text>
                    ) : (
                        times.map(item => (
                            <view className="timeItem" key={item}>
                                <text className="timeText">{item}</text>

                                <view
                                    className="smallButton danger"
                                    bindtap={() => removeTime(item)}
                                >
                                    <text className="smallButtonText">删除</text>
                                </view>
                            </view>
                        ))
                    )}
                </view>

                <view
                    className="button primary"
                    bindtap={() => setShowTimePicker(true)}
                >
                    <text className="buttonText">添加重启时间</text>
                </view>

                {showTimePicker ? (
                    <view className="pickerPanel">
                        <text className="pickerTitle">
                            选择重启时间：{formatTime(selectedHour, selectedMinute)}
                        </text>

                        <view className="pickerColumns">
                            <scroll-view
                                className="pickerColumn"
                                scroll-orientation="vertical"
                            >
                                {hourList.map(hour => (
                                    <view
                                        key={`hour-${hour}`}
                                        className={
                                            selectedHour === hour
                                                ? 'pickerOption pickerOptionActive'
                                                : 'pickerOption'
                                        }
                                        bindtap={() => setSelectedHour(hour)}
                                    >
                                        <text
                                            className={
                                                selectedHour === hour
                                                    ? 'pickerOptionText pickerOptionTextActive'
                                                    : 'pickerOptionText'
                                            }
                                        >
                                            {pad(hour)} 时
                                        </text>
                                    </view>
                                ))}
                            </scroll-view>

                            <scroll-view
                                className="pickerColumn"
                                scroll-orientation="vertical"
                            >
                                {minuteList.map(minute => (
                                    <view
                                        key={`minute-${minute}`}
                                        className={
                                            selectedMinute === minute
                                                ? 'pickerOption pickerOptionActive'
                                                : 'pickerOption'
                                        }
                                        bindtap={() => setSelectedMinute(minute)}
                                    >
                                        <text
                                            className={
                                                selectedMinute === minute
                                                    ? 'pickerOptionText pickerOptionTextActive'
                                                    : 'pickerOptionText'
                                            }
                                        >
                                            {pad(minute)} 分
                                        </text>
                                    </view>
                                ))}
                            </scroll-view>
                        </view>

                        <view className="row">
                            <view
                                className="button"
                                bindtap={() => setShowTimePicker(false)}
                            >
                                <text className="buttonText">取消</text>
                            </view>

                            <view
                                className="button success"
                                bindtap={addSelectedTime}
                            >
                                <text className="buttonText">确认添加</text>
                            </view>
                        </view>
                    </view>
                ) : null}

                <text className="hint">
                    当前已设置 {times.length} 个重启时间
                </text>
            </view>

            <view className="card">
                <text className="label">请求日志</text>

                <scroll-view
                    scroll-orientation="vertical"
                    className="logList"
                >
                    {logs.length === 0
                        ? (
                            <text className="hint">暂无日志</text>
                        )
                        : logs.map(item => (
                            <view className="logItem" key={String(item.id)}>
                                <text className={item.ok ? 'logOk' : 'logFail'}>
                                    [{item.time}] {item.trigger === 'manual' ? '手动' : '定时'}
                                    ：{item.ok ? '成功' : '失败'}
                                </text>
                                <text className="logMsg">{item.message}</text>
                            </view>
                        ))}
                </scroll-view>
            </view>
        </view>
    )
}


if (import.meta.webpackHot) {
    import.meta.webpackHot.accept()
}

