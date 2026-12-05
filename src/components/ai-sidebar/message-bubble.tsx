'use client';

interface MessageBubbleProps {
  message: {
    id: string;
    role: 'user' | 'assistant';
    content: string;
  };
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[88%] rounded-none border-2 px-3.5 py-2.5 text-xs sm:text-sm leading-[1.6] ${
          isUser
            ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
            : 'border-steel_blue-800 border-l-4 border-l-brick_red bg-papaya_whip-900 text-deep_space_blue'
        }`}
      >
        {!isUser && (
          <div className="font-bold text-[11px] uppercase tracking-[0.12em] mb-1 text-brick_red">
            Asisten PRD
          </div>
        )}
        <div className="whitespace-pre-wrap">{message.content}</div>
      </div>
    </div>
  );
}
