'use client';

import { FormEvent, useState } from 'react';

interface AssignmentSubmitFormProps {
  assignmentId: string;
}

export function AssignmentSubmitForm({
  assignmentId
}: AssignmentSubmitFormProps) {
  const [content, setContent] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | 'error'>(
    'idle'
  );
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus('saving');
    setMessage(null);

    try {
      const response = await fetch(
        `/api/assignments/${assignmentId}/submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content })
        }
      );

      if (!response.ok) {
        throw new Error('Submission failed');
      }

      setStatus('done');
      setMessage('Asignación enviada correctamente.');
    } catch (error) {
      console.error(error);
      setStatus('error');
      setMessage('No se pudo enviar la asignación.');
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="assignment-content">
        Entrega
        <textarea
          id="assignment-content"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          rows={4}
          required
          placeholder="Describe tu entrega..."
        />
      </label>
      <button
        className="site-header__button"
        type="submit"
        disabled={status === 'saving'}
      >
        {status === 'saving' ? 'Enviando...' : 'Enviar asignación'}
      </button>
      {message && <p>{message}</p>}
    </form>
  );
}
