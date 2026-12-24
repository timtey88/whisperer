import '@fontsource/roboto'
import { path } from '@tauri-apps/api'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { basename } from '@tauri-apps/api/path'
import * as webview from '@tauri-apps/api/webviewWindow'
import * as dialog from '@tauri-apps/plugin-dialog'
import * as fs from '@tauri-apps/plugin-fs'
import { useContext, useEffect, useRef, useState } from 'react'
import { toast } from 'react-hot-toast'
import { useLocation } from 'react-router-dom'
import { useLocalStorage } from 'usehooks-ts'
import successSound from '~/assets/success.mp3'
import * as config from '~/lib/config'
import * as transcript from '~/lib/transcript'
import { useConfirmExit } from '~/lib/useConfirmExit'
import { NamedPath, ls, openPath, pathToNamedPath, startKeepAwake, stopKeepAwake, validateFileAndGetError, getSupportedFormatsString } from '~/lib/utils'
import { getX86Features } from '~/lib/x86Features'
import { ErrorModalContext } from '~/providers/ErrorModal'
import { useFilesContext } from '~/providers/FilesProvider'
import { BatchItem, useTranscription } from '~/providers/TranscriptionProvider'
import { useHistory } from '~/providers/HistoryProvider'
import { usePreferenceProvider } from '~/providers/Preference'

export interface TranscriptionResult {
	fileName: string
	status: 'completed' | 'failed' | 'canceled' | 'incomplete'
	duration: number // in seconds
	startTime: number
	endTime: number
	error?: string
	modelPath?: string
	useGpu?: boolean
}

export function viewModel() {
	const location = useLocation()
	const [settingsVisible, setSettingsVisible] = useState(location.hash === '#settings')
	const loadedHistoryEntryRef = useRef<string | null>(null)
	const [segments, setSegments] = useState<transcript.Segment[] | null>(null)
	const [audio, setAudio] = useState<HTMLAudioElement | null>(null)
	const [fileSize, setFileSize] = useState<number | null>(null)
	const [audioDuration] = useState<number | null>(null)
	const [transcriptionResult, setTranscriptionResult] = useState<TranscriptionResult | null>(null)
	const [showTranscriptionResult, setShowTranscriptionResult] = useState(false)
	const [transcriptTab, setTranscriptTab] = useLocalStorage<'transcript' | 'summary'>('prefs_transcript_tab', 'transcript')

	const { files, setFiles } = useFilesContext()
	const { 
		transcription, 
		startTranscription, 
		abortTranscription,
		completeTranscription,
		failTranscription,
		cancelTranscription,
		batch,
		setBatch,
		abortRef
	} = useTranscription()
	const { getHistoryEntry, getProcessingEntry } = useHistory()
	const preference = usePreferenceProvider()
	const preferenceRef = useRef(preference)

	// Use global transcription state
	// A batch counts as loading in the short gaps between files too
	const loading = transcription.isActive || !!batch?.running
	const isAborting = transcription.isAborting
	const progress = transcription.current?.progress ?? null
	const currentPhase = transcription.current?.phase ?? 'Loading Model'

	useConfirmExit((segments?.length ?? 0) > 0 || loading)
	const [hasModels, setHasModels] = useState<boolean>(false)

	const { setState: setErrorModal } = useContext(ErrorModalContext)

	async function onFilesChanged() {
		if (files.length === 1) {
			try {
				setAudio(new Audio(convertFileSrc(files[0].path)))
			} catch (error) {
				console.error('Failed to create audio:', error)
				setAudio(null)
			}
		} else {
			setAudio(null)
		}
	}

	function clearFiles() {
		setFiles([])
		setBatch(null)
		setAudio(null)
		setSegments(null)
		setFileSize(null)
		setTranscriptionResult(null)
		setShowTranscriptionResult(false)
	}

	async function checkIfCrashedRecently() {
		const isCrashed = await invoke<boolean>('is_crashed_recently')
		if (isCrashed) {
			preference.setUseGpu(false)
			dialog.message('The application crashed recently. GPU acceleration has been disabled as a precaution.')
			await invoke('rename_crash_file')
		}
	}

	useEffect(() => {
		setFiles([])
		if (!(files.length === 1)) {
			setAudio(null)
		}
	}, [location])

	useEffect(() => {
		checkIfCrashedRecently()
	}, [])

	useEffect(() => {
		onFilesChanged()
		// New files replace the list of a finished batch
		if (files.length > 0 && batch && !batch.running) {
			setBatch(null)
		}
	}, [files])



	useEffect(() => {
		preferenceRef.current = preference
	}, [preference])

	// Handle viewing history entries from navigation state
	useEffect(() => {
		const loadHistoryEntry = async () => {
			const navigationState = location.state as any
			if (navigationState?.viewHistoryEntry && loadedHistoryEntryRef.current !== navigationState.viewHistoryEntry) {
				const historyEntry = getHistoryEntry(navigationState.viewHistoryEntry)
				if (historyEntry) {
					// Load it once, so it doesn't replace files chosen later
					loadedHistoryEntryRef.current = historyEntry.id
					// console.log('Loading segments from history entry:', historyEntry.id)
					
					// Set the file info for the history entry
					setFiles([{ name: historyEntry.fileName, path: historyEntry.filePath }])
					
					// Load segments from history entry (works for both processing and completed)
					if (historyEntry.segments && historyEntry.segments.length > 0) {
						setSegments(historyEntry.segments)
					} else {
						setSegments(null)
					}
				}
			}
		}
		
		loadHistoryEntry()
	}, [location.state, getHistoryEntry])

	// Sync segments during active transcription
	useEffect(() => {
		const syncSegments = async () => {
			if (transcription.isActive) {
				const processingEntry = getProcessingEntry()
				if (processingEntry) {
					// console.log('Syncing segments from history. Count:', processingEntry.segments?.length || 0)
					setSegments(processingEntry.segments && processingEntry.segments.length > 0 ? processingEntry.segments : null)
				}
			}
		}
		
		syncSegments()
	}, [transcription.isActive, getProcessingEntry])

	// Real-time updates during transcription - poll for new segments
	useEffect(() => {
		if (!transcription.isActive) return
		
		const interval = setInterval(() => {
			const processingEntry = getProcessingEntry()
			if (processingEntry) {
				const segments = processingEntry.segments || []
				setSegments(currentSegments => {
					// Only update if segment count changed to avoid unnecessary re-renders
					if (!currentSegments || currentSegments.length !== segments.length) {
						// console.log('Real-time segment update. Count:', segments.length)
						return segments.length > 0 ? segments : null
					}
					return currentSegments
				})
			}
		}, 500) // Poll every 500ms for real-time updates

		return () => clearInterval(interval)
	}, [transcription.isActive, getProcessingEntry])

	// Removed direct segment listener to avoid conflicts with TranscriptionProvider
	// Now relying solely on global state sync for live UI updates



	// handleNewSegment removed - now handled by TranscriptionProvider



	async function onAbort() {
		abortTranscription() // This now handles the event emission internally
	}

	async function selectFiles() {
		const selected = await dialog.open({
			multiple: true,
			filters: [
				{
					name: 'Audio or Video files',
					extensions: [...config.audioExtensions, ...config.videoExtensions],
				},
			],
		})
		if (selected) {
			const newFiles: NamedPath[] = []
			for (const path of selected) {
				const name = await basename(path)
				newFiles.push({ path, name })
			}
			setFiles(newFiles)

		}
	}

	async function checkModelExists() {
		try {
			const configPath = await invoke<string>('get_models_folder')
			const entries = await ls(configPath)
			const filtered = entries.filter((e) => e.name?.endsWith('.bin'))
			if (filtered.length === 0) {
				// No models found - user needs to manually download models
				// console.log('No models found. Please download a model manually from settings.')
				setHasModels(false)
			} else {
				// Models found - update state
				setHasModels(true)
				if (!preference.modelPath || !(await fs.exists(preference.modelPath))) {
					// if model path not found set another one as default
					const absPath = await path.join(configPath, filtered[0].name)
					preference.setModelPath(absPath)
				}
			}
		} catch (e) {
			console.error('Error checking models folder:', e)
			// Model folder might not exist yet, this is OK for manual setup
			setHasModels(false)
		}
	}

	async function handleDrop() {
		listen<{ paths: string[] }>('tauri://drag-drop', async (event) => {
			const newFiles: NamedPath[] = []
			const invalidFiles: string[] = []
			
			for (const path of event.payload.paths) {
				const file = await pathToNamedPath(path)
				const validation = validateFileAndGetError(file.name)
				
				if (validation.isValid) {
					newFiles.push({ name: file.name, path: file.path })
				} else {
					invalidFiles.push(file.name)
				}
			}
			
			// Show error for invalid files
			if (invalidFiles.length > 0) {
				const fileList = invalidFiles.join(', ')
				const errorMessage = invalidFiles.length === 1 
					? `Invalid file: ${fileList}. ${getSupportedFormatsString()}`
					: `Invalid files: ${fileList}. ${getSupportedFormatsString()}`
				
				toast.error(errorMessage, {
					duration: 5000,
					style: {
						maxWidth: '500px',
					},
				})
			}
			
			// Only set files if we have valid ones
			if (newFiles.length > 0) {
				setFiles(newFiles)
			} else if (invalidFiles.length > 0) {
				// Clear any existing files if all dropped files were invalid
				setFiles([])
			}
		})
	}

	async function checkVulkanOk() {
		try {
			await invoke('check_vulkan')
		} catch (error) {
			console.error(error)
			await dialog.message(
				`Your GPU is unsupported in this version of Whisperer. Please download a compatible version from the releases page.`,
				{
					kind: 'error',
				}
			)
		}
	}

	async function CheckCpuAndInit() {
		const features = await getX86Features()
		if (features) {
			const unsupported = Object.entries(features || {})
				.filter(([_, feature]) => feature.enabled && !feature.support)
				.map(([name]) => name)
			if (unsupported.length > 0) {
				// Found unsupported features
				await dialog.message(
					`Your CPU doesn't support some required features (${unsupported.join(
						','
					)}). The application may not work properly on this system.`,
					{
						kind: 'error',
					}
				)
				return // Don't run anything
			}
		}

		handleDrop()
		checkModelExists()
	}

	useEffect(() => {
		checkVulkanOk()
		CheckCpuAndInit()
	}, [])



	// Transcribe the chosen files one after another. Each result is saved in History
	async function transcribeAll() {
		const items: BatchItem[] = files.map((file) => ({ file, status: 'waiting' }))
		const update = (index: number, status: BatchItem['status'], running = true) => {
			items[index] = { ...items[index], status }
			setBatch({ items: [...items], running })
		}

		abortRef.current = false
		for (let i = 0; i < items.length && !abortRef.current; i++) {
			update(i, 'running')
			let status: BatchItem['status'] = 'failed'
			try {
				status = await transcribeFile(items[i].file.path, true)
			} catch (error) {
				console.error('Transcription error: ', error)
			}
			update(i, status)
		}

		const finished = items.map((item) => (item.status === 'waiting' ? { ...item, status: 'canceled' as const } : item))
		setBatch({ items: finished, running: false })
		setSegments(null)
		if (!abortRef.current) {
			const completed = finished.filter((item) => item.status === 'completed').length
			const message = `${completed} of ${finished.length} files transcribed`
			if (completed === finished.length) {
				toast.success(message, { position: 'bottom-center' })
			} else {
				toast.error(message, { position: 'bottom-center' })
			}
			notifyFinished()
		}
	}

	async function transcribe(path: string) {
		abortRef.current = false
		await transcribeFile(path, false)
	}

	// Play a sound and bring the window to the front, if enabled in Settings
	function notifyFinished() {
		if (preferenceRef.current.soundOnFinish) {
			new Audio(successSound).play()
		}
		if (preferenceRef.current.focusOnFinish) {
			webview.getCurrentWebviewWindow().unminimize()
			webview.getCurrentWebviewWindow().setFocus()
		}
	}

	async function transcribeFile(path: string, inBatch: boolean): Promise<BatchItem['status']> {
		startKeepAwake()

		setSegments(null)
		setTranscriptTab('transcript')
		setShowTranscriptionResult(false) // Hide any previous result

		// Get file information and set up result tracking
		const fileName = await basename(path)
		const processStartTime = performance.now()

		// Start global transcription tracking
		let entryId: string | null = null
		try {
			entryId = await startTranscription(
				{ fileName, filePath: path },
				{
					modelPath: preferenceRef.current.modelPath || undefined,
					useGpu: preferenceRef.current.useGpu || undefined,
					settings: { modelOptions: preferenceRef.current.modelOptions }
				}
			)
		} catch (error) {
			console.error('Failed to start transcription tracking:', error)
			// Continue with transcription even if history fails
		}
		
		// Basic audio file validation
		try {
			const fileInfo = await fs.stat(path)
			setFileSize(fileInfo.size)
			
			// Check if file is too small (likely corrupted or empty)
			if (fileInfo.size < 1024) { // Less than 1KB
				throw new Error(`Audio file is too small (${fileInfo.size} bytes). The file may be corrupted or empty.`)
			}
			
			// Check file extension for basic format validation
			const lowerPath = path.toLowerCase()
			const supportedExtensions = ['.mp3', '.wav', '.m4a', '.flac', '.ogg', '.aac', '.mp4', '.mov', '.avi', '.mkv', '.webm']
			const hasValidExtension = supportedExtensions.some(ext => lowerPath.endsWith(ext))
			
			if (!hasValidExtension) {
				console.warn('File extension may not be supported:', path)
			}
		} catch (error) {
			// If file validation fails, show error immediately
			const errorString = String(error)
			const processingDuration = Math.round((performance.now() - processStartTime) / 1000)
			
			setTranscriptionResult({
				fileName,
				status: 'failed',
				duration: processingDuration,
				startTime: Date.now(),
				endTime: Date.now(),
				error: errorString,
				modelPath: preferenceRef.current.modelPath || undefined,
				useGpu: preferenceRef.current.useGpu || undefined
			})
			setShowTranscriptionResult(true)
			
			// Update global state
			await failTranscription(entryId, errorString, processingDuration)
			
			stopKeepAwake()
			if (!inBatch) {
				setErrorModal?.({ log: errorString, open: true })
			}
			return 'failed' // Exit early if validation fails
		}

		const modelPath = preferenceRef.current.modelPath
		
		// First, try to load the model - handle this error separately
		try {
			await invoke('load_model', { modelPath, gpuDevice: preferenceRef.current.gpuDevice, useGpu: preferenceRef.current.useGpu })
		} catch (modelError) {
			console.error('Model loading failed:', modelError)
			const errorString = String(modelError)
			const transcriptionEndTime = Date.now()
			const processingDuration = Math.round((transcriptionEndTime - processStartTime) / 1000)
			
			// Immediately fail the transcription with specific model error
			let userFriendlyError: string
			if (errorString.includes('not all tensors loaded') || errorString.includes('failed to load model')) {
				userFriendlyError = `Model is corrupted or incomplete. To fix this:
• Go to the Models page in the app
• Re-download the corrupted model
• Try transcription again

If this persists:
• Check available disk space
• Restart the application
• Contact support if the issue continues`
			} else {
				userFriendlyError = `Model loading failed: ${errorString}`
			}
			
			const transcriptionResult = {
				fileName,
				status: 'failed' as const,
				duration: processingDuration,
				startTime: transcriptionEndTime - (processingDuration * 1000),
				endTime: transcriptionEndTime,
				error: userFriendlyError,
				modelPath: modelPath || undefined,
				useGpu: preferenceRef.current.useGpu || undefined
			}
			setTranscriptionResult(transcriptionResult)
			setShowTranscriptionResult(true)
			
			// Fail global transcription (this will update history and clear abort state)
			await failTranscription(entryId, userFriendlyError, processingDuration)
			
			stopKeepAwake()
			return 'failed'
		}

		// Model loaded successfully, now proceed with transcription
		try {
			// The user may have canceled while the model was loading
			if (abortRef.current) {
				throw new Error('Transcription canceled')
			}
			const options = {
				path,
				...preferenceRef.current.modelOptions,
			}
			
			const diarizeOptions = { threshold: preferenceRef.current.diarizeThreshold, max_speakers: preferenceRef.current.maxSpeakers, enabled: preferenceRef.current.recognizeSpeakers }
			const res: transcript.Transcript = await invoke('transcribe', {
				options,
				modelPath,
				diarizeOptions,
				ffmpegOptions: preferenceRef.current.ffmpegOptions,
			})

			// Calculate time
			const processingDuration = Math.round((performance.now() - processStartTime) / 1000)
			console.info(`Transcribe took ${processingDuration} seconds.`)

			setSegments(res.segments)
			// The backend can still return a result after a late cancel
			if (abortRef.current) {
				throw new Error('Transcription canceled')
			}
			// Note: segments are now automatically stored in history by TranscriptionProvider
			
			// Set successful transcription result for local display
			const transcriptionEndTime = Date.now()
			const transcriptionResult = {
				fileName,
				status: 'completed' as const,
				duration: processingDuration,
				startTime: transcriptionEndTime - (processingDuration * 1000),
				endTime: transcriptionEndTime,
				modelPath: modelPath || undefined,
				useGpu: preferenceRef.current.useGpu || undefined
			}
			setTranscriptionResult(transcriptionResult)
			setShowTranscriptionResult(true)
			
			// Complete global transcription (this will update history)
			await completeTranscription(entryId, res.segments, processingDuration)
			
			if (!inBatch) {
				toast.success(`Transcription completed in ${processingDuration} seconds`, { position: 'bottom-center' })
			}
			return 'completed'
		} catch (error) {
			const processingDuration = Math.round((performance.now() - processStartTime) / 1000)
			const transcriptionEndTime = Date.now()
			
			if (abortRef.current) {
				// Transcription was canceled
				const transcriptionResult = {
					fileName,
					status: 'canceled' as const,
					duration: processingDuration,
					startTime: transcriptionEndTime - (processingDuration * 1000),
					endTime: transcriptionEndTime,
					modelPath: modelPath || undefined,
					useGpu: preferenceRef.current.useGpu || undefined
				}
				setTranscriptionResult(transcriptionResult)
				setShowTranscriptionResult(true)
				
				// Cancel global transcription (this will update history)
				await cancelTranscription(entryId, processingDuration)
				return 'canceled'
			} else {
				// Transcription failed - provide better error messages
				const errorString = String(error)
				let userFriendlyError = errorString
				
				// Check for common whisper encoding errors
				if (errorString.includes('failed to encode') || errorString.includes('whisper_full_with_state')) {
					userFriendlyError = `Audio encoding failed. This might be due to:
• Corrupted or invalid audio file
• Unsupported audio format
• File may be too short or empty
• Try converting to a different audio format (WAV, MP3, etc.)

Original error: ${errorString}`
				} else if (errorString.includes('audio file doesn\'t exist')) {
					userFriendlyError = `Audio file not found. Please check if the file exists and try again.`
				} else if (errorString.includes('no segments found')) {
					userFriendlyError = `No speech detected in the audio file. Please check if:
• The audio file contains spoken content
• The audio volume is sufficient
• The file is not corrupted`
				} else if (errorString.includes('failed to load model') || errorString.includes('not all tensors loaded')) {
					userFriendlyError = `Model is corrupted or incomplete. To fix this:
• Go to the Models page in the app
• Re-download the corrupted model
• Try transcription again

If this persists:
• Check available disk space
• Restart the application
• Contact support if the issue continues`
				}
				
				const transcriptionResult = {
					fileName,
					status: 'failed' as const,
					duration: processingDuration,
					startTime: transcriptionEndTime - (processingDuration * 1000),
					endTime: transcriptionEndTime,
					error: userFriendlyError,
					modelPath: modelPath || undefined,
					useGpu: preferenceRef.current.useGpu || undefined
				}
				setTranscriptionResult(transcriptionResult)
				setShowTranscriptionResult(true)
				
				// Fail global transcription (this will update history)
				await failTranscription(entryId, userFriendlyError, processingDuration)
				
				console.error('Transcription error: ', error)
				if (!inBatch) {
					setErrorModal?.({ log: userFriendlyError, open: true })
				}
				return 'failed'
			}
		} finally {
			stopKeepAwake()
			if (!abortRef.current && !inBatch) {
				notifyFinished()
			}
		}
	}

	return {
		transcriptTab,
		setTranscriptTab,
		preference: preference,
		openPath,
		selectFiles,
		isAborting,
		settingsVisible,
		setSettingsVisible,
		loading,
		progress,
		currentPhase,
		fileSize,
		audioDuration,
		audio,
		setAudio,
		files,
		setFiles,
		segments,
		setSegments,
		transcribe,
		transcribeAll,
		batch,
		onAbort,
		transcriptionResult,
		setTranscriptionResult,
		showTranscriptionResult,
		setShowTranscriptionResult,
		clearFiles,
		hasModels,
	}
}
