import { useNavigate } from 'react-router-dom'
import { cx } from '~/lib/utils'
import { BatchItem, BatchItemStatus } from '~/providers/TranscriptionProvider'

interface BatchPanelProps {
	items: BatchItem[]
	loading: boolean
	finished: boolean
	hasModels: boolean
	onSelect: () => void
	onClear: () => void
	onTranscribe: () => void
}

const statusLabels: Record<BatchItemStatus, string> = {
	waiting: 'Waiting',
	running: 'Transcribing',
	completed: 'Done',
	failed: 'Failed',
	canceled: 'Canceled',
}

const statusColors: Record<BatchItemStatus, string> = {
	waiting: 'badge-ghost',
	running: 'badge-primary',
	completed: 'badge-success',
	failed: 'badge-error',
	canceled: 'badge-warning',
}

export default function BatchPanel({ items, loading, finished, hasModels, onSelect, onClear, onTranscribe }: BatchPanelProps) {
	const navigate = useNavigate()
	const started = loading || finished

	return (
		<div className="mt-2 space-y-4">
			<ul className="bg-base-200 rounded-lg divide-y divide-base-300 max-h-80 overflow-y-auto">
				{items.map(({ file, status }, index) => (
					<li key={`${index}-${file.path}`} className="flex items-center justify-between gap-3 px-4 py-3">
						<span className="truncate" title={file.path}>
							{file.name}
						</span>
						{started && <span className={cx('badge badge-sm shrink-0', statusColors[status])}>{statusLabels[status]}</span>}
					</li>
				))}
			</ul>

			{!loading && (
				<>
					<div className="flex gap-2">
						<button onClick={onSelect} className="btn btn-outline btn-sm flex-1">
							Change Files
						</button>
						<button onClick={onClear} className="btn btn-outline btn-sm">
							Clear
						</button>
					</div>
					{finished ? (
						<button onClick={() => navigate('/history')} className="btn btn-primary w-full">
							View in History
						</button>
					) : (
						<button onClick={onTranscribe} disabled={!hasModels} className="btn btn-primary w-full">
							Transcribe {items.length} Files
						</button>
					)}
					{!hasModels && !finished && (
						<div className="alert alert-warning">
							<span className="text-sm">No models installed. Go to Settings → Model Management to download models.</span>
						</div>
					)}
				</>
			)}
		</div>
	)
}
