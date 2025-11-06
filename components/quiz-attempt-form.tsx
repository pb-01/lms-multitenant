'use client';

import { FormEvent, useMemo, useState } from 'react';

type QuizQuestion = {
  id: string;
  prompt: string;
  type?: string;
  options?: string[];
};

interface QuizAttemptFormProps {
  lessonId: string;
  questions: QuizQuestion[];
}

export function QuizAttemptForm({
  lessonId,
  questions
}: QuizAttemptFormProps) {
  const initialAnswers = useMemo(
    () =>
      questions.reduce<Record<string, unknown>>((acc, question) => {
        acc[question.id] = question.type === 'single_choice' ? '' : '';
        return acc;
      }, {}),
    [questions]
  );

  const [answers, setAnswers] = useState<Record<string, unknown>>(
    initialAnswers
  );
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | 'error'>(
    'idle'
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus('saving');
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/lessons/${lessonId}/quiz/attempt`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answers })
        }
      );

      if (!response.ok) {
        throw new Error('Quiz submission failed');
      }

      const data = await response.json();
      setStatus('done');
      setFeedback(`Puntaje: ${(data.attempt?.score ?? 0) * 100}%`);
    } catch (error) {
      console.error(error);
      setStatus('error');
      setFeedback('No se pudo enviar el quiz.');
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <h3>Quiz</h3>
      {questions.map((question) => (
        <div key={question.id}>
          <p>{question.prompt}</p>
          {question.type === 'single_choice' && question.options ? (
            <select
              value={String(answers[question.id] ?? '')}
              onChange={(event) =>
                setAnswers((prev) => ({
                  ...prev,
                  [question.id]: event.target.value
                }))
              }
              required
            >
              <option value="">Selecciona una opción</option>
              {question.options.map((option, index) => (
                <option key={option} value={index}>
                  {option}
                </option>
              ))}
            </select>
          ) : (
            <textarea
              rows={3}
              value={String(answers[question.id] ?? '')}
              onChange={(event) =>
                setAnswers((prev) => ({
                  ...prev,
                  [question.id]: event.target.value
                }))
              }
              placeholder="Respuesta..."
              required
            />
          )}
        </div>
      ))}
      <button
        className="site-header__button"
        type="submit"
        disabled={status === 'saving'}
      >
        {status === 'saving' ? 'Enviando...' : 'Enviar respuestas'}
      </button>
      {feedback && <p>{feedback}</p>}
    </form>
  );
}
