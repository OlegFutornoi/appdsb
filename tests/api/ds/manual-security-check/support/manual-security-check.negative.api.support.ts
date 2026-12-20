export function expectedWinnerStatus(confirmStatus: number): 'applied' | 'refused' {
    return confirmStatus === 200 ? 'applied' : 'refused';
}
