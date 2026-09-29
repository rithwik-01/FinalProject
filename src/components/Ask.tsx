'use client';

import React, {useState, useRef, useEffect} from 'react';
import Markdown from './Markdown';
import { useLanguage } from '@/contexts/LanguageContext';
import RepoInfo from '@/types/repoinfo';
import getRepoUrl from '@/utils/getRepoUrl';
import ModelSelectionModal from './ModelSelectionModal';
import {
  createChatWebSocket,
  closeWebSocket,
  ChatCompletionRequest,
} from '@/utils/websocketClient';

interface Model {
  id: string;
  name: string;
}

interface Provider {
  id: string;
  name: string;
  models: Model[];
  supportsCustomModel?: boolean;
}

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

// A finished exchange kept in the conversation log so previous
// question/answer pairs are preserved instead of being overwritten.
// A committed chat exchange.
interface ChatTurn {
  kind: 'chat';
  question: string;
  response: string;
}

type ConversationTurn = ChatTurn;

interface AskProps {
  repoInfo: RepoInfo;
  provider?: string;
  model?: string;
  isCustomModel?: boolean;
  customModel?: string;
  language?: string;
  onRef?: (ref: { clearConversation: () => void }) => void;
}

const Ask: React.FC<AskProps> = ({
  repoInfo,
  provider = '',
  model = '',
  isCustomModel = false,
  customModel = '',
  language = 'en',
  onRef,
}) => {
  const [question, setQuestion] = useState('');
  const [response, setResponse] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Model selection state
  const [selectedProvider, setSelectedProvider] = useState(provider);
  const [selectedModel, setSelectedModel] = useState(model);
  const [isCustomSelectedModel, setIsCustomSelectedModel] = useState(isCustomModel);
  const [customSelectedModel, setCustomSelectedModel] = useState(customModel);
  const [isModelSelectionModalOpen, setIsModelSelectionModalOpen] = useState(false);
  const [isComprehensiveView, setIsComprehensiveView] = useState(true);

  // Get language context for translations
  const { messages } = useLanguage();

  // Completed exchanges rendered as stacked sections above the live response.
  const [conversationTurns, setConversationTurns] = useState<ConversationTurn[]>([]);
  // The question that produced the currently-streaming response.
  const [currentQuestion, setCurrentQuestion] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const responseRef = useRef<HTMLDivElement>(null);
  const conversationEndRef = useRef<HTMLDivElement>(null);
  const providerRef = useRef(provider);
  const modelRef = useRef(model);

  // Focus input on component mount
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  // Expose clearConversation method to parent component
  useEffect(() => {
    if (onRef) {
      onRef({ clearConversation });
    }
  }, [onRef]);

  // Keep the newest content in view as the conversation grows or streams.
  useEffect(() => {
    if (responseRef.current) {
      responseRef.current.scrollTop = responseRef.current.scrollHeight;
    }
    if (conversationEndRef.current) {
      conversationEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [response, conversationTurns]);

  // Close WebSocket when component unmounts
  useEffect(() => {
    return () => {
      closeWebSocket(webSocketRef.current);
    };
  }, []);

  useEffect(() => {
    providerRef.current = provider;
    modelRef.current = model;
  }, [provider, model]);

  useEffect(() => {
    const fetchModel = async () => {
      try {
        setIsLoading(true);

        const response = await fetch('/api/models/config');
        if (!response.ok) {
          throw new Error(`Error fetching model configurations: ${response.status}`);
        }

        const data = await response.json();

        // use latest provider/model ref to check
        if(providerRef.current == '' || modelRef.current== '') {
          setSelectedProvider(data.defaultProvider);

          // Find the default provider and set its default model
          const selectedProvider = data.providers.find((p:Provider) => p.id === data.defaultProvider);
          if (selectedProvider && selectedProvider.models.length > 0) {
            setSelectedModel(selectedProvider.models[0].id);
          }
        } else {
          setSelectedProvider(providerRef.current);
          setSelectedModel(modelRef.current);
        }
      } catch (err) {
        console.error('Failed to fetch model configurations:', err);
      } finally {
        setIsLoading(false);
      }
    };
    if(provider == '' || model == '') {
      fetchModel()
    }
  }, [provider, model]);

  const clearConversation = () => {
    setQuestion('');
    setResponse('');
    setConversationTurns([]);
    setCurrentQuestion('');
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  // Build the message list for previously completed turns so follow-up
  // questions carry the earlier conversation as context.
  const buildHistoryFromTurns = (): Message[] =>
    conversationTurns.flatMap(turn =>
      [
        { role: 'user' as const, content: turn.question },
        { role: 'assistant' as const, content: turn.response },
      ]
    );
  const downloadresponse = (content: string = response) =>{
  const blob = new Blob([content], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `response-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

  // WebSocket reference
  const webSocketRef = useRef<WebSocket | null>(null);
  // True while an HTTP fallback is running, so the WebSocket close handler
  // doesn't also commit a (partial/errored) turn.
  const fallbackActiveRef = useRef(false);

  // Fallback to HTTP if WebSocket fails
  const fallbackToHttp = async (
    requestBody: ChatCompletionRequest,
    committedQuestion: string
  ) => {
    try {
      // Make the API call using HTTP
      const apiResponse = await fetch(`/api/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });

      if (!apiResponse.ok) {
        throw new Error(`API error: ${apiResponse.status}`);
      }

      // Process the streaming response
      const reader = apiResponse.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('Failed to get response reader');
      }

      // Read the stream
      let fullResponse = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        fullResponse += chunk;
        setResponse(fullResponse);
      }

      // Append the finished answer to the conversation log.
      commitTurn(committedQuestion, fullResponse);
    } catch (error) {
      console.error('Error during HTTP fallback:', error);
      setResponse(prev => prev + '\n\nError: Failed to get a response. Please try again.');
    } finally {
      fallbackActiveRef.current = false;
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!question.trim() || isLoading) return;

    handleConfirmAsk();
  };

  // Handle confirm and send request
  const handleConfirmAsk = async () => {
    // Capture the question for this turn and clear the input so the user
    // can immediately type a follow-up.
    const askedQuestion = question;

    fallbackActiveRef.current = false;
    setIsLoading(true);
    setResponse('');
    setCurrentQuestion(askedQuestion);
    setQuestion('');
    try {
      // Create initial message
      const initialMessage: Message = {
        role: 'user',
        content: askedQuestion
      };

      // Include previously completed turns so the backend keeps context,
      // then append the new question.
      const newHistory: Message[] = [...buildHistoryFromTurns(), initialMessage];

      // Prepare request body
      const requestBody: ChatCompletionRequest = {
        repo_url: getRepoUrl(repoInfo),
        type: repoInfo.type,
        messages: newHistory.map(msg => ({
          role: msg.role as 'user' | 'assistant',
          content: msg.content
        })),
        provider: selectedProvider,
        model: isCustomSelectedModel ? customSelectedModel : selectedModel,
        language: language
      };

      // Add tokens if available
      if (repoInfo?.token) {
        requestBody.token = repoInfo.token;
      }

      // Close any existing WebSocket connection
      closeWebSocket(webSocketRef.current);

      let fullResponse = '';

      // Create a new WebSocket connection
      webSocketRef.current = createChatWebSocket(
        requestBody,
        // Message handler
        (message: string) => {
          fullResponse += message;
          setResponse(fullResponse);
        },
        // Error handler
        (error: Event) => {
          console.error('WebSocket error:', error);
          setResponse(prev => prev + '\n\nError: WebSocket connection failed. Falling back to HTTP...');

          // Fallback to HTTP if WebSocket fails
          fallbackActiveRef.current = true;
          fallbackToHttp(requestBody, askedQuestion);
        },
        // Close handler
        () => {
          if (fallbackActiveRef.current) return;
          // The answer is final, so append it to the log.
          commitTurn(askedQuestion, fullResponse);

          setIsLoading(false);
        }
      );
    } catch (error) {
      console.error('Error during API call:', error);
      setResponse(prev => prev + '\n\nError: Failed to get a response. Please try again.');
      setIsLoading(false);
    }
  };

  // Move a finished exchange out of the live response area and into the
  // persistent conversation log.
  const commitTurn = (turnQuestion: string, turnResponse: string) => {
    if (!turnQuestion && !turnResponse) return;

    setConversationTurns(prev => [...prev, {
      kind: 'chat',
      question: turnQuestion,
      response: turnResponse,
    }]);
    setResponse('');
    setCurrentQuestion('');
  };

  const [buttonWidth, setButtonWidth] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Measure button width and update state
  useEffect(() => {
    if (buttonRef.current) {
      const width = buttonRef.current.offsetWidth;
      setButtonWidth(width);
    }
  }, [messages.ask?.askButton, isLoading]);

  return (
    <div className="relative flex flex-col min-h-full">
      {/* Conversation log: previous turns are preserved and new results
          are appended below as their own sections. */}
      <div className="flex-1 px-4 pt-4 space-y-6">
        {conversationTurns.map((turn, idx) => {
          // Chat turn.
          return (
            <div key={idx} className="space-y-2">
              {/* User question */}
              <div className="border-l-2 border-[var(--primary)] pl-3">
  <p className="text-xs font-medium text-[var(--text-secondary)] mb-0.5">You</p>
  <div className="text-sm text-[var(--text-primary)] whitespace-pre-wrap break-words">{turn.question}</div>
</div>

              {/* Assistant response */}
              <div className="rounded-lg border border-[var(--border)]">
                <div className="p-4">
                  <Markdown content={turn.response} />
                </div>
                <div className="p-2 flex justify-end items-center border-t border-[var(--border)]">
                  <button
                    onClick={() => downloadresponse(turn.response)}
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2 py-1 rounded-md hover:bg-[var(--surface-2)] flex items-center gap-1"
                    title="Download response as markdown file"
                  >
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Download
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Live turn: the question being asked and its streaming response */}
        {(currentQuestion || response) && (
          <div className="space-y-2">
            {currentQuestion && (
              <div className="border-l-2 border-[var(--primary)] pl-3">
  <p className="text-xs font-medium text-[var(--text-secondary)] mb-0.5">You</p>
  <div className="text-sm text-[var(--text-primary)] whitespace-pre-wrap break-words">{currentQuestion}</div>
</div>
            )}

            {response && (
              <div className="rounded-lg border border-[var(--border)]">
                <div
                  ref={responseRef}
                  className="p-4 max-h-[500px] overflow-y-auto"
                >
                  <Markdown content={response} />
                </div>

                <div className="p-2 flex justify-end items-center border-t border-[var(--border)]">
                  {/* Download button */}
                  <button
                    onClick={() => downloadresponse(response)}
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2 py-1 rounded-md hover:bg-[var(--surface-2)] flex items-center gap-1"
                    title="Download response as markdown file"
                  >
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Download
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Loading indicator */}
        {isLoading && !response && (
          <div className="p-4 border-t border-[var(--border)]">
            <div className="flex items-center space-x-2">
              <div className="animate-pulse flex space-x-1">
                <div className="h-2 w-2 bg-[var(--primary)] rounded-full"></div>
                <div className="h-2 w-2 bg-[var(--primary)] rounded-full"></div>
                <div className="h-2 w-2 bg-[var(--primary)] rounded-full"></div>
              </div>
              <span className="text-xs text-[var(--text-secondary)]">
                Thinking...
              </span>
            </div>
          </div>
        )}

        {/* Anchor used to keep the latest content in view */}
        <div ref={conversationEndRef} />
      </div>

      {/* Input area — pinned to the bottom of the conversation for easy typing */}
      <div className="sticky bottom-0 bg-[var(--surface-1)] border-t border-[var(--border)] px-4 py-3 mt-4">
        <div className="flex items-center justify-between mb-2">
          {/* Model selection button */}
          <button
            type="button"
            onClick={() => setIsModelSelectionModalOpen(true)}
            className="text-xs px-2.5 py-1 rounded border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] transition-colors flex items-center gap-1.5"
          >
            <span>{selectedProvider}/{isCustomSelectedModel ? customSelectedModel : selectedModel}</span>
            <svg className="h-3.5 w-3.5 text-[var(--primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>

          {/* Clear the whole conversation */}
          {(conversationTurns.length > 0 || response || currentQuestion
            ) && (
            <button
              id="ask-clear-conversation"
              onClick={clearConversation}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--primary)] px-2 py-1 rounded-md hover:bg-[var(--surface-2)]"
            >
              Clear conversation
            </button>
          )}
        </div>

        {/* Question input */}
        <form onSubmit={handleSubmit}>
          <div className="sr-only" role="status" aria-live="polite">{isLoading ? 'Generating answer…' : ''}</div>
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={messages.ask?.placeholder || 'What would you like to know about this codebase?'}
              className="field block w-full px-4 py-3 text-[15px]"
              style={{ paddingRight: `${buttonWidth + 24}px` }}
              disabled={isLoading}
            />
            <button
              ref={buttonRef}
              type="submit"
              disabled={isLoading || !question.trim()}
              className={`absolute right-3 top-1/2 transform -translate-y-1/2 px-4 py-2 rounded-md font-medium text-sm ${
                isLoading || !question.trim()
                  ? 'bg-[var(--button-disabled-bg)] text-[var(--button-disabled-text)] cursor-not-allowed'
                  : 'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]'
              } transition-all duration-200 flex items-center gap-1.5`}
            >
              {isLoading ? (
                <div className="w-4 h-4 rounded-full border-2 border-t-transparent border-[var(--primary-foreground)] animate-spin" />
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                  </svg>
                  <span>{messages.ask?.askButton || 'Ask'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Model Selection Modal */}
      <ModelSelectionModal
        isOpen={isModelSelectionModalOpen}
        onClose={() => setIsModelSelectionModalOpen(false)}
        provider={selectedProvider}
        setProvider={setSelectedProvider}
        model={selectedModel}
        setModel={setSelectedModel}
        isCustomModel={isCustomSelectedModel}
        setIsCustomModel={setIsCustomSelectedModel}
        customModel={customSelectedModel}
        setCustomModel={setCustomSelectedModel}
        isComprehensiveView={isComprehensiveView}
        setIsComprehensiveView={setIsComprehensiveView}
        showFileFilters={false}
        onApply={() => {
          console.log('Model selection applied:', selectedProvider, selectedModel);
        }}
        showWikiType={false}
      />
    </div>
  );
};

export default Ask;
