import pino from "pino";
import { createWriteStream } from "node:fs";

export type Logger = pino.Logger;

/**
 * Crea un logger que escribe a consola y archivo
 */
export function createFileLogger(level: "debug" | "info", logFile: string): Logger {
  const isDev = process.env.NODE_ENV === "development";

  // Stream para archivo
  const fileStream = createWriteStream(logFile, { flags: "a" });

  // Logger para archivo (JSON estructurado)
  const fileLogger = pino(
    {
      level,
      timestamp: pino.stdTimeFunctions.isoTime
    },
    fileStream
  );

  // Logger para consola (pretty en desarrollo)
  const consoleLogger = pino(
    {
      level,
      transport: isDev
        ? {
            target: "pino-pretty",
            options: {
              colorize: true,
              translateTime: "HH:MM:ss.l",
              ignore: "pid,hostname"
            }
          }
        : undefined
    }
  );

  // Wrapper que escribe a ambos
  return new Proxy(consoleLogger, {
    get(target, prop) {
      return (...args: any[]) => {
        // Escribir a consola
        (target as any)[prop](...args);
        // Escribir a archivo
        (fileLogger as any)[prop](...args);
      };
    }
  }) as Logger;
}

/**
 * Crea un logger solo para consola
 */
export function createConsoleLogger(level: "debug" | "info"): Logger {
  const isDev = process.env.NODE_ENV === "development";

  return pino({
    level,
    transport: isDev
      ? {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "HH:MM:ss.l",
            ignore: "pid,hostname"
          }
        }
      : undefined
  });
}
