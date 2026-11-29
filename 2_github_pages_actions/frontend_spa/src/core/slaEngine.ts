/**
 * SlaEngine — Motor Matemático Canônico de SLA Útil do Hub Olympos V5.9
 */
export interface SlaCalculoResultado {
  slaMinutos: number;
  dataEntregaEstimada: Date;
  dataEntregaIso: string;
  textoFormatado: string;
}

export const SlaEngine = {
  HORA_INICIO: 8,
  MINUTO_INICIO: 0,
  HORA_FIM: 15,
  MINUTO_FIM: 0,
  MINUTOS_DIA_UTIL: 420,
  MINUTOS_POR_TAREFA: 90,

  _adicionarDias(date: Date, dias: number): Date {
    const res = new Date(date.getTime());
    res.setDate(res.getDate() + dias);
    return res;
  },

  normalizarInicioExpediente(dataEntrada: Date | string | number): Date {
    let d = dataEntrada instanceof Date ? new Date(dataEntrada.getTime()) : new Date(dataEntrada);
    if (isNaN(d.getTime())) {
      d = new Date();
    }

    const diaSemana = d.getDay();
    const hora = d.getHours();
    const minuto = d.getMinutes();
    const segundo = d.getSeconds();
    const milisegundo = d.getMilliseconds();

    if (diaSemana === 6) {
      d = this._adicionarDias(d, 2);
      d.setHours(this.HORA_INICIO, this.MINUTO_INICIO, 0, 0);
      return d;
    }
    if (diaSemana === 0) {
      d = this._adicionarDias(d, 1);
      d.setHours(this.HORA_INICIO, this.MINUTO_INICIO, 0, 0);
      return d;
    }

    const minDoDia = hora * 60 + minuto + segundo / 60 + milisegundo / 60000;
    const minInicio = this.HORA_INICIO * 60 + this.MINUTO_INICIO;
    const minFim = this.HORA_FIM * 60 + this.MINUTO_FIM;

    if (minDoDia < minInicio) {
      d.setHours(this.HORA_INICIO, this.MINUTO_INICIO, 0, 0);
      return d;
    }

    if (minDoDia >= minFim) {
      const diasParaAvancar = diaSemana === 5 ? 3 : 1;
      d = this._adicionarDias(d, diasParaAvancar);
      d.setHours(this.HORA_INICIO, this.MINUTO_INICIO, 0, 0);
      return d;
    }

    return d;
  },

  calcularSla(dataSubmissao: Date | string | number, tarefasAFrente?: number): SlaCalculoResultado {
    const fila = typeof tarefasAFrente === 'number' && tarefasAFrente >= 0 ? tarefasAFrente : 0;
    const slaMinutosTotal = (fila + 1) * this.MINUTOS_POR_TAREFA;
    let cursor = this.normalizarInicioExpediente(dataSubmissao);
    let minutosRestantes = slaMinutosTotal;

    while (minutosRestantes > 0) {
      const minCursor = cursor.getHours() * 60 + cursor.getMinutes() + cursor.getSeconds() / 60;
      const minFimDia = this.HORA_FIM * 60 + this.MINUTO_FIM;
      const disponivelHoje = minFimDia - minCursor;

      if (minutosRestantes <= disponivelHoje) {
        cursor = new Date(cursor.getTime() + minutosRestantes * 60 * 1000);
        minutosRestantes = 0;
      } else {
        minutosRestantes -= disponivelHoje;
        const diaSemana = cursor.getDay();
        const diasParaAvancar = diaSemana === 5 ? 3 : 1;
        cursor = this._adicionarDias(cursor, diasParaAvancar);
        cursor.setHours(this.HORA_INICIO, this.MINUTO_INICIO, 0, 0);
      }
    }

    return {
      slaMinutos: slaMinutosTotal,
      dataEntregaEstimada: cursor,
      dataEntregaIso: cursor.toISOString(),
      textoFormatado: this.formatarPrevisao(cursor, slaMinutosTotal)
    };
  },

  calcularConclusao(dataSubmissao: Date | string | number, filaPendente?: number): Date {
    return this.calcularSla(dataSubmissao, filaPendente).dataEntregaEstimada;
  },

  formatarPrevisao(dataObj: Date, minutos: number): string {
    const dias = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
    const diaNome = dias[dataObj.getDay()];
    const diaNum = String(dataObj.getDate()).padStart(2, '0');
    const mesNum = String(dataObj.getMonth() + 1).padStart(2, '0');
    const ano = dataObj.getFullYear();
    const hh = String(dataObj.getHours()).padStart(2, '0');
    const mm = String(dataObj.getMinutes()).padStart(2, '0');

    const horas = Math.floor(minutos / 60);
    const mins = minutos % 60;
    const duracaoStr = mins > 0 ? `${horas}h${mins}min` : `${horas}h00`;

    return `Previsão em até ${duracaoStr} (${diaNome}, ${diaNum}/${mesNum}/${ano} às ${hh}h${mm})`;
  }
};

if (typeof window !== 'undefined') {
  window.SlaEngine = SlaEngine;
  window.OlymposSlaEngine = SlaEngine;
}
if (typeof globalThis !== 'undefined') {
  (globalThis as Record<string, unknown>).SlaEngine = SlaEngine;
  (globalThis as Record<string, unknown>).OlymposSlaEngine = SlaEngine;
}

export default SlaEngine;
