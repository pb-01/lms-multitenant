'use client';

import { useState } from 'react';

interface LessonCompleteButtonProps {
  lessonId: string;
}

export function LessonCompleteButton({ lessonId }: LessonCompleteButtonProps) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | 'error'>(
    'idle'
  );

  const markComplete = async () => {
    try {
      setStatus('saving');
      const response = await fetch(`/api/lessons/${lessonId}/complete`, {
        method: 'POST'
      });
      if (!response.ok) {
        throw new Error('Failed to mark lesson complete');
      }
      setStatus('done');
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  };

  return (
    <button
      type="button"
      className="site-header__button"
      onClick={markComplete}
      disabled={status === 'saving' || status === 'done'}
    >
      {status === 'idle' && 'Marcar como completada'}
      {status === 'saving' && 'Guardando...'}
      {status === 'done' && '¡Completada!'}
      {status === 'error' && 'Reintentar'}
    </button>
  );
}
