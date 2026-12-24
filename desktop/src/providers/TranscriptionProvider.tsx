import { MutableRefObject, ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react'
import { useLocalStorage } from 'usehooks-ts'
import { listen, emit } from '@tauri-apps/api/event'
import { convertFileSrc } from '@tauri-apps/api/core'
import { NamedPath } from '~/lib/utils'
import { HistoryEntry, useHistory } from './HistoryProvider'

export interface CurrentTranscription {
	id: string
	fileName: string
	filePath: string
	progress: number
	phase: string
	startTime: number
	modelPath?: string
	useGpu?: boolean
	settings?: {
		modelOptions?: any
	}
	// Note: segments are now stored in history, not here
}

export type BatchItemStatus = 'waiting' | 'running' | 'completed' | 'failed' | 'canceled'

export interface BatchItem {
	file: NamedPath
	status: BatchItemStatus
}

export interface BatchState {
	items: BatchItem[]
	running: boolean
}

interface TranscriptionState {
	isActive: boolean
	current: CurrentTranscription | null
	isAborting: boolean
	isCompleting: boolean
	error?: string
}

interface TranscriptionContextValue {
	transcription: TranscriptionState
	startTranscription: (file: { fileName: string; filePath: string }, options?: {
		modelPath?: string
		useGpu?: boolean
		settings?: any
	}) => Promise<string>
	updateProgress: (progress: number, phase: string) => Promise<void>
	setSegments: (segments: any[]) => void
	abortTranscription: () => void
	abortTranscriptionByEntry: (entryId?: string) => boolean
	completeTranscription: (entryId: string | null, segments: any[], processingDuration?: number) => Promise<void>
	failTranscription: (entryId: string | null, error: string, processingDuration?: number) => Promise<void>
	cancelTranscription: (entryId: string | null, processingDuration?: number) => Promise<void>
	// Several files transcribed one after another. Kept here so it survives page changes
	batch: BatchState | null
	setBatch: (batch: BatchState | null) => void
	abortRef: MutableRefObject<boolean>
	clearTranscription: () => void
}

const TranscriptionContext = createContext<TranscriptionContextValue | null>(null)

export function TranscriptionProvider({ children }: { children: ReactNode }) {
	const { addHistoryEntry, updateHistoryEntry, getProcessingEntry, addSegment } = useHistory()
	const [batch, setBatch] = useState<BatchState | null>(null)

	// True once the user cancels. Reset when a new transcription or batch starts
	const abortRef = useRef(false)

	// History entry of the running transcription. Results are only saved to this entry
	const activeEntryRef = useRef<{ id: string; startTime: number } | null>(null)
	
	// Use localStorage to persist transcription state across page navigation
	const [transcriptionState, setTranscriptionState] = useLocalStorage<TranscriptionState>('current_transcription', {
		isActive: false,
		current: null,
		isAborting: false,
		isCompleting: false,
		error: undefined
	})

	const stateRef = useRef(transcriptionState)
	useEffect(() => {
		stateRef.current = transcriptionState
	}, [transcriptionState])

	// Use transcriptionState directly - no separate memory state needed

	// Store listener cleanup functions for proper cleanup
	const listenerCleanupRef = useRef<{
		progressUnlisten?: () => void
		segmentUnlisten?: () => void  
	}>({})

	// Store audio duration cache for progress estimation
	const audioDurationRef = useRef<number | null>(null)

	// Progress estimation based on segment timestamps since backend doesn't emit progress events
	const estimateProgressFromSegment = async (segment: any) => {
		const currentState = stateRef.current
		if (!currentState.current || currentState.isCompleting) {
			return
		}

		try {
			// Get audio duration if not cached
			if (!audioDurationRef.current && currentState.current.filePath) {
				audioDurationRef.current = await getAudioDuration(currentState.current.filePath)
			}

			const segmentEndTime = segment.stop || segment.end || 0 // in milliseconds
			let audioDuration = audioDurationRef.current || 0 // in milliseconds

			// Dynamic estimation refinement: if segment extends beyond our estimated duration,
			// adjust the duration estimate upward (conservative approach)
			if (segmentEndTime > audioDuration * 0.8) {
				const newEstimate = segmentEndTime * 1.2 // Add 20% buffer for remaining audio
				if (newEstimate > audioDuration) {
					audioDuration = newEstimate
					audioDurationRef.current = newEstimate
					// console.log('🔥 PROGRESS ESTIMATION - Refined duration estimate:', {
					// 	oldEstimate: audioDurationRef.current,
					// 	newEstimate,
					// 	segmentEndTime
					// })
				}
			}

			if (audioDuration > 0 && segmentEndTime > 0) {
				// Calculate progress percentage based on segment timing
				const rawProgress = Math.min(95, (segmentEndTime / audioDuration) * 100)
				const estimatedProgress = Math.floor(rawProgress)

				// Determine phase based on progress and segment activity
				let phase = currentState.current.phase
				if (estimatedProgress >= 1 && phase === 'Loading Model') {
					phase = 'Transcribing'
				} else if (estimatedProgress >= 90) {
					phase = 'Post-Processing'
				}

				// Only update if progress has meaningfully changed (at least 1% or phase change)
				if (estimatedProgress > currentState.current.progress || phase !== currentState.current.phase) {
					// console.log('🔥 PROGRESS ESTIMATION - Updating based on segment timing:', {
					// 	segmentEndTime,
					// 	audioDuration,
					// 	estimatedProgress,
					// 	currentProgress: currentState.current.progress,
					// 	newPhase: phase,
					// 	currentPhase: currentState.current.phase
					// })
					
					await updateProgress(estimatedProgress, phase)
				}
			}
		} catch (error) {
			console.error('🔥 PROGRESS ESTIMATION - Failed to estimate progress from segment:', error)
		}
	}

	// Get audio file duration using Web Audio API or fallback estimation
	const getAudioDuration = async (filePath: string): Promise<number> => {
		try {
			// First try using HTML5 audio element for better Tauri compatibility
			const audio = new Audio()
			
			const loadAudio = () => new Promise<number>((resolve, reject) => {
				audio.onloadedmetadata = () => {
					const durationMs = audio.duration * 1000
					// console.log('🔥 AUDIO DURATION - Detected using HTML5 Audio:', { filePath, durationMs })
					resolve(durationMs)
				}
				audio.onerror = () => reject(new Error('Failed to load audio metadata'))
				audio.src = convertFileSrc(filePath)
			})

			const duration = await Promise.race([
				loadAudio(),
				new Promise<number>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 3000))
			])

			return duration
		} catch (error) {
			// console.warn('🔥 AUDIO DURATION - HTML5 Audio failed, using dynamic estimation:', error)
			
			// Fallback: Dynamic estimation based on segment progression
			// Start with a conservative estimate and adjust as segments arrive
			return 60000 // Default 60 seconds - will be refined dynamically
		}
	}

	// Standalone function to set up listeners - called before transcription starts
	const setupListeners = async (entryId: string) => {
		// console.log('🔥 LISTENER DEBUG - Setting up event listeners BEFORE transcription starts')
		
		// Clean up existing listeners first
		cleanupListeners()

		try {
			// Listen for transcription progress
			listenerCleanupRef.current.progressUnlisten = await listen('transcribe_progress', async (event) => {
				const value = event.payload as number
				const currentState = stateRef.current
				if (value >= 0 && value <= 100 && currentState.current) {
					let phase = currentState.current.phase
					// Update phase based on progress
					if (value >= 10 && value < 95) {
						phase = 'Transcribing'
					} else if (value >= 95) {
						phase = 'Post-Processing'
					}
					
					await updateProgress(value, phase)
				}
			})

			// Listen for new segments - append directly to segments array in history
			listenerCleanupRef.current.segmentUnlisten = await listen<any>('new_segment', async (event) => {
				const { payload } = event
				// console.log('🔥 SEGMENT DEBUG - Received new segment event:', {
				// 	payload,
				// 	timestamp: new Date().toISOString(),
				// 	payloadType: typeof payload,
				// 	isArray: Array.isArray(payload)
				// })
				
				// Ignore segments that arrive after this transcription ended
				if (activeEntryRef.current?.id !== entryId) {
					return
				}
				// We await the segment addition to prevent race conditions with the progress update that follows.
				await addSegment(entryId, payload).catch(error => {
					console.error('Failed to add segment to history:', error)
				})
				// Estimate progress based on segment timing since backend doesn't emit progress events
				await estimateProgressFromSegment(payload)
			})

			// console.log('🔥 LISTENER DEBUG - All event listeners set up successfully')
		} catch (error) {
			console.error('🔥 LISTENER DEBUG - Failed to set up listeners:', error)
			throw error
		}
	}

	// Function to clean up listeners
	const cleanupListeners = () => {
		// console.log('🔥 LISTENER DEBUG - Cleaning up event listeners')
		listenerCleanupRef.current.progressUnlisten?.()
		listenerCleanupRef.current.segmentUnlisten?.()
		listenerCleanupRef.current = {}
	}

	// Clean up listeners when transcription becomes inactive  
	useEffect(() => {
		if (!transcriptionState.isActive) {
			cleanupListeners()
		}
	}, [transcriptionState.isActive])

	// Check for orphaned processing entries on mount (browser refresh scenario)
	useEffect(() => {
		const processingEntry = getProcessingEntry()
		if (processingEntry && !transcriptionState.isActive) {
			// There's a processing entry but no active transcription - likely app was restarted
			// Mark it as incomplete
			updateHistoryEntry(processingEntry.id, {
				status: 'incomplete',
				endTime: Date.now(),
				duration: Math.round((Date.now() - processingEntry.startTime) / 1000)
			})
		}
	}, [])

	// Force clear any corrupted localStorage state on app startup
	useEffect(() => {
		// Nuclear option: clear any corrupted state
		if (transcriptionState.isAborting || (transcriptionState.isActive && !transcriptionState.current)) {
			// console.log('Detected corrupted state, force clearing localStorage')
			localStorage.removeItem('current_transcription')
			localStorage.removeItem('transcription_history')
			
			// Force reset to clean state
			const cleanState = {
				isActive: false,
				current: null,
				isAborting: false,
				isCompleting: false,
				error: undefined
			}
			setTranscriptionState(cleanState)
		}
	}, [])

	const updateState = (updates: Partial<TranscriptionState>) => {
		setTranscriptionState(prevState => {
			const newState = { ...prevState, ...updates }
	
			// Validate state before updating to prevent invalid combinations
			const validatedState = { ...newState }
	
			// Rule: isAborting should be false when isActive is false
			if (!validatedState.isActive && validatedState.isAborting) {
				validatedState.isAborting = false
			}
	
			// Rule: isCompleting should be false when isActive is false
			if (!validatedState.isActive && validatedState.isCompleting) {
				validatedState.isCompleting = false
			}
	
			// Rule: current should be null when isActive is false
			if (!validatedState.isActive && validatedState.current) {
				validatedState.current = null
			}
	
			return validatedState
		})
	}

	const startTranscription = async (
		file: { fileName: string; filePath: string }, 
		options?: {
			modelPath?: string
			useGpu?: boolean
			settings?: any
		}
	) => {
		const startTime = Date.now()
		const newTranscription: Omit<CurrentTranscription, 'id'> = {
			fileName: file.fileName,
			filePath: file.filePath,
			progress: 0,
			phase: 'Loading Model',
			startTime,
			modelPath: options?.modelPath,
			useGpu: options?.useGpu,
			settings: options?.settings
		}

		try {
			// Clear cached audio duration for new transcription
			audioDurationRef.current = null
			
			// Add processing entry to history immediately
			const id = await addHistoryEntry({
				fileName: file.fileName,
				filePath: file.filePath,
				status: 'processing',
				duration: 0,
				startTime,
				endTime: 0, // Will be set when completed
				progress: 0,
				phase: 'Loading Model',
				modelPath: options?.modelPath,
				useGpu: options?.useGpu,
				settings: options?.settings
			})

			activeEntryRef.current = { id, startTime }

			// Set up event listeners BEFORE activating transcription to catch all segments
			// console.log('🔥 TIMING DEBUG - Setting up listeners before activating transcription')
			await setupListeners(id)

			updateState({
				isActive: true,
				current: { id, ...newTranscription },
				isAborting: false,
				isCompleting: false,
				error: undefined
			})

			// console.log('🔥 TIMING DEBUG - Transcription activated, listeners are ready')
			return id
		} catch (error) {
			console.error('Failed to start transcription:', error)
			throw error
		}
	}

	const updateProgress = async (progress: number, phase: string) => {
		// Use functional setState to get the latest state and prevent race conditions
		setTranscriptionState(prevState => {
			if (!prevState.current || prevState.isCompleting) {
				// console.log('Skipping progress update - no current transcription or completing:', { 
				// 	hasCurrent: !!prevState.current, 
				// 	isCompleting: prevState.isCompleting,
				// 	progress,
				// 	phase 
				// })
				return prevState // Return previous state without changes
			}

			// console.log('Updating progress:', { progress, phase })

			// Return the new state
			return {
				...prevState,
				current: {
					...prevState.current,
					progress,
					phase
				}
			}
		})

		// Now, update the history entry. This part is outside the state update to keep it clean.
		const entryId = activeEntryRef.current?.id
		if (entryId) {
			await updateHistoryEntry(entryId, { progress, phase }).catch(error => {
				console.error('Failed to update progress in history:', error)
			})
		}
	}

	const setSegments = (_segments: any[]) => {
		// Legacy method - segments are now stored in history automatically
		// This method is kept for compatibility but is a no-op
		// console.log('setSegments called - segments are now stored in history automatically')
	}

	// Shared function to emit abort event - prevents duplicates
	const emitAbortEvent = () => {
		emit('abort_transcribe').catch(error => {
			console.error('Failed to emit abort_transcribe event:', error)
		})
	}

	const abortTranscription = () => {
		abortRef.current = true
		updateState({
			isAborting: true
		})
		
		// Emit abort event to backend
		emitAbortEvent()
		
		// Mark the entry as canceled right away, even if the backend doesn't throw an error
		cancelTranscription(activeEntryRef.current?.id ?? null)
	}

	// Enhanced abort function that can be called from anywhere with optional entry validation
	const abortTranscriptionByEntry = (entryId?: string) => {
		const currentState = stateRef.current
		
		// If entry ID is provided, validate it matches current transcription
		if (entryId && currentState.current && currentState.current.id !== entryId) {
			console.warn('Cannot abort - entry ID mismatch:', { 
				providedId: entryId, 
				currentId: currentState.current?.id 
			})
			return false
		}
		
		// If no active transcription, cannot abort
		if (!currentState.isActive || !currentState.current) {
			console.warn('Cannot abort - no active transcription')
			return false
		}
		
		abortTranscription()
		return true
	}

	// Save the final state of a transcription and make room for the next one.
	// Does nothing if that transcription already ended, for example because it was canceled.
	const finishTranscription = async (entryId: string | null, updates: Partial<HistoryEntry>, error?: string) => {
		const entry = activeEntryRef.current
		if (!entry || entry.id !== entryId) {
			return
		}
		activeEntryRef.current = null
		cleanupListeners()

		const endTime = Date.now()
		try {
			await updateHistoryEntry(entry.id, {
				endTime,
				duration: Math.round((endTime - entry.startTime) / 1000),
				...updates
			})
		} catch (updateError) {
			console.error('Failed to save the transcription result in history:', updateError)
		} finally {
			setTranscriptionState({
				isActive: false,
				current: null,
				isAborting: false,
				isCompleting: false,
				error
			})
		}
	}

	const withDuration = (duration?: number) => (duration ? { duration } : {})

	const completeTranscription = async (entryId: string | null, segments: any[], processingDuration?: number) => {
		if (activeEntryRef.current?.id !== entryId) {
			return
		}
		updateState({ isCompleting: true })
		await finishTranscription(entryId, {
			status: 'completed',
			progress: 100,
			phase: 'Completed',
			segments,
			...withDuration(processingDuration)
		})
	}

	const failTranscription = async (entryId: string | null, error: string, processingDuration?: number) => {
		await finishTranscription(entryId, { status: 'failed', progress: 0, phase: 'Failed', error, ...withDuration(processingDuration) }, error)
	}

	const cancelTranscription = async (entryId: string | null, processingDuration?: number) => {
		await finishTranscription(entryId, { status: 'canceled', phase: 'Canceled', ...withDuration(processingDuration) })
	}

	const clearTranscription = () => {
		// Clear both memory and localStorage state immediately
		const clearedState = {
			isActive: false,
			current: null,
			isAborting: false,
			isCompleting: false,
			error: undefined
		}
		setTranscriptionState(clearedState)
	}

	const contextValue: TranscriptionContextValue = {
		transcription: transcriptionState,
		startTranscription,
		updateProgress,
		setSegments,
		abortTranscription,
		abortTranscriptionByEntry,
		completeTranscription,
		failTranscription,
		cancelTranscription,
		clearTranscription,
		batch,
		setBatch,
		abortRef
	}

	return (
		<TranscriptionContext.Provider value={contextValue}>
			{children}
		</TranscriptionContext.Provider>
	)
}

export function useTranscription() {
	const context = useContext(TranscriptionContext)
	if (!context) {
		throw new Error('useTranscription must be used within a TranscriptionProvider')
	}
	return context
}
