import { useEffect } from 'react';
import { webviewWindow } from '@tauri-apps/api';
import { toast } from 'react-hot-toast';

// Components
import Layout from '~/components/Layout';
import NavigationBar from '~/components/NavigationBar';
import MainContent from '~/components/MainContent';
import LanguageInput from '~/components/LanguageInput';
import TextArea from '~/components/TextArea';
import AudioInput from '~/pages/home/AudioInput';
import AudioPlayer from './AudioPlayer';
import BatchPanel from './BatchPanel';
import EnhancedProgressPanel from '~/components/EnhancedProgressPanel';
import TranscriptionSummaryPanel from '~/components/TranscriptionSummaryPanel';

// Utils
import { viewModel } from './viewModel';
import { validateFileAndGetError } from '~/lib/utils';
import { BatchItem } from '~/providers/TranscriptionProvider';

export default function Home() {
  const vm = viewModel();

  // Check if the current file is valid for transcription
  const isValidFile = vm.files.length > 0 ? validateFileAndGetError(vm.files[0].name).isValid : false;
  
  // Check if transcription can proceed (valid file + models available)
  const canTranscribe = isValidFile && vm.hasModels;

  // Several files are shown as a list, before, during and after transcription
  const batchItems: BatchItem[] | null =
    vm.batch?.items ?? (vm.files.length > 1 ? vm.files.map((file) => ({ file, status: 'waiting' as const })) : null);
  const runningFile = vm.batch?.items.find((item) => item.status === 'running')?.file;

  async function showWindow() {
    const currentWindow = webviewWindow.getCurrentWebviewWindow();
    await currentWindow.show();
    if (import.meta.env.PROD) {
      await currentWindow.setFocus();
    }
  }

  useEffect(() => {
    showWindow();
    
    // Check for app reset completion and show notification
    const resetCompleted = localStorage.getItem('app_reset_complete');
    if (resetCompleted === 'true') {
      // Remove the flag to prevent showing on every reload
      localStorage.removeItem('app_reset_complete');
      // Show success notification
      toast.success('App has been reset successfully. All settings and data have been cleared.', {
        duration: 5000,
        position: 'bottom-center'
      });
    }
  }, []);

  return (
    <Layout>
      <NavigationBar />

      <MainContent maxWidth="md">
        <div className="flex flex-col gap-4">
          <LanguageInput />
          
          {/* Several files */}
          {batchItems && (
            <BatchPanel
              items={batchItems}
              loading={vm.loading}
              finished={!!vm.batch && !vm.batch.running}
              hasModels={vm.hasModels}
              onSelect={vm.selectFiles}
              onClear={vm.clearFiles}
              onTranscribe={vm.transcribeAll}
            />
          )}

          {/* No file selected state */}
          {!batchItems && vm.files.length === 0 && (
            <div className="mt-2">
              <div className="label">
                <span className="label-text text-lg font-medium">Select Files</span>
              </div>
              <AudioInput onClick={vm.selectFiles} />
            </div>
          )}

          {/* File selected state */}
          {!batchItems && vm.files.length > 0 && (
            <div className="mt-2">
              <div className="space-y-4">
                {/* File information and audio player */}
                {vm.audio ? (
                  <AudioPlayer 
                    label={vm.files[0].name} 
                    onLabelClick={() => vm.openPath(vm.files[0])} 
                    audio={vm.audio} 
                  />
                ) : (
                  <div className="bg-base-200 p-4 rounded-lg">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">{vm.files[0].name}</p>
                        <p className="text-sm text-base-content/60">Loading audio...</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* File actions */}
                {!vm.loading && (
                  <div className="flex gap-2">
                    <button 
                      onClick={vm.selectFiles}
                      className="btn btn-outline btn-sm flex-1"
                    >
                      Change File
                    </button>
                    <button 
                      onClick={vm.clearFiles}
                      className="btn btn-outline btn-sm"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {/* Transcribe section */}
                {vm.files.length > 0 && !vm.loading && (
                  <div className="mt-4">
                    {canTranscribe ? (
                      <button 
                        onClick={() => vm.transcribe(vm.files[0].path)} 
                        className="btn btn-primary w-full"
                      >
                        Transcribe
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <button 
                          disabled
                          className="btn btn-primary w-full opacity-50 cursor-not-allowed"
                        >
                          Transcribe
                        </button>
                        {!isValidFile ? (
                          <div className="alert alert-error">
                            <span className="text-sm">
                              {validateFileAndGetError(vm.files[0].name).error}
                            </span>
                          </div>
                        ) : !vm.hasModels ? (
                          <div className="alert alert-warning">
                            <span className="text-sm">
                              No models installed. Go to Settings → Model Management to download models.
                            </span>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </MainContent>

      <div className="flex flex-col items-center w-full px-6">
        <div className="w-full max-w-4xl mt-8">
          {vm.loading && (
            <EnhancedProgressPanel 
              isAborting={vm.isAborting} 
              onAbort={vm.onAbort} 
              progress={vm.progress}
              fileName={runningFile?.name ?? vm.files[0]?.name}
              fileSize={vm.fileSize || undefined}
              modelPath={vm.preference.modelPath}
              modelOptions={vm.preference.modelOptions}
              useGpu={vm.preference.useGpu || false}
              currentPhase={vm.currentPhase}
            />
          )}

          {!batchItems && vm.showTranscriptionResult && vm.transcriptionResult && (
            <TranscriptionSummaryPanel 
              result={vm.transcriptionResult}
              onDismiss={() => vm.setShowTranscriptionResult(false)}
            />
          )}

          {!batchItems && (vm.segments || vm.loading) && (
            <div className="mt-4">
              <TextArea
                setSegments={vm.setSegments}
                file={vm.files[0]}
                placeholder="Transcript will be displayed here shortly..."
                segments={vm.segments}
                readonly={vm.loading}
              />
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
