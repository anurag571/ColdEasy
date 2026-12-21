/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from './Toast';
import { RowControls } from './RowControls';
import { useState } from 'react';
import { useAdminToast } from './Toast';

afterEach(() => cleanup());

function Harness() {
  const toast = useAdminToast();
  const [rows, setRows] = useState(['a', 'b', 'c']);
  return (
    <ul>
      {rows.map((row, index) => (
        <li key={row}>
          {row}
          <RowControls
            index={index}
            count={rows.length}
            onMove={(direction) => {
              setRows((current) => {
                const next = current.slice();
                const target = index + direction;
                const [item] = next.splice(index, 1);
                next.splice(target, 0, item);
                return next;
              });
            }}
            onRemove={() => {
              const removed = rows[index];
              const at = index;
              setRows((current) => current.filter((_, itemIndex) => itemIndex !== index));
              toast.undo('Row removed. Undo', () => {
                setRows((current) => {
                  const next = current.slice();
                  next.splice(at, 0, removed);
                  return next;
                });
              });
            }}
          />
        </li>
      ))}
    </ul>
  );
}

describe('RowControls', () => {
  it('disables up on the first row and down on the last', () => {
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    const ups = screen.getAllByRole('button', { name: 'Move up' });
    const downs = screen.getAllByRole('button', { name: 'Move down' });
    expect(ups[0]).toHaveProperty('disabled', true);
    expect(downs[downs.length - 1]).toHaveProperty('disabled', true);
    expect(ups[1]).toHaveProperty('disabled', false);
  });

  it('removes a row and restores it with Undo', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove row' })[1]);
    expect(screen.queryByText('b')).toBeNull();
    expect(screen.getByText('Row removed. Undo')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('b')).toBeTruthy();
    vi.useRealTimers();
  });
});
